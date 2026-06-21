import { ForbiddenException, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { DashboardController, requireAgency } from './dashboard.controller';
import { DashboardService } from '../services/dashboard.service';
import { MetricCacheService } from '../services/metric-cache.service';
import { MetricCalculatorService } from '../services/metric-calculator.service';
import { BudgetService } from '../services/budget.service';
import { DashboardMetricRepository } from '../dashboard-metric.repository';
import { InMemoryMetricCacheAdapter } from '../adapters/in-memory-metric-cache.adapter';
import { FakeMetricSource, type FakeSeed } from '../testing/fake-metric-source';
import type { AuthUser } from '../../../common/decorators/current-user.decorator';
import type { PrismaService } from '../../../common/prisma/prisma.service';

function noDbPrisma(): PrismaService {
  const reject = () => Promise.reject(new Error('no db'));
  return {
    dashboardMetric: { findFirst: reject, findMany: reject, create: reject, update: reject },
  } as unknown as PrismaService;
}

const seed: FakeSeed = {
  programs: [
    {
      id: 'prog-7',
      agencyId: 'agency-12',
      programName: 'P7',
      budgetCode: 'B7',
      periodStart: new Date('2026-09-01'),
      periodEnd: new Date('2026-11-30'),
      supportPolicy: { ratio: 0.8 },
      ruleVersion: 'welfare-2026.1',
      budgetTotal: 100000000,
    },
    {
      id: 'prog-99',
      agencyId: 'agency-OTHER', // 타 기관 사업
      programName: 'P99',
      budgetCode: 'B99',
      periodStart: new Date('2026-09-01'),
      periodEnd: new Date('2026-11-30'),
      supportPolicy: {},
      ruleVersion: null,
      budgetTotal: 5000000,
    },
  ],
  payoutsByProgram: {
    'prog-7': [{ status: 'paid', supportAmount: 24800000, employerAmount: 6200000 }],
  },
  countsByScopeKey: {
    'agency-12:prog-7': {
      participants: 84,
      matchConfirmation: { confirmed: 61, applied: 61 },
      completions: { verified: 320, total: 327 },
      payouts: { paid: 49, pending: 3, failed: 1, held: 0, requested: 53 },
    },
  },
  jobStatuses: { 'prog-7': { open: 5, filled: 12, done: 40, cancelled: 1 } },
  mapPoints: { 'prog-7': [{ type: 'job', lat: 36.81, lng: 127.14, count: 3 }] },
  riskSignals: [
    { id: 'r1', type: 'payout', severity: 'block', reason: '계좌오류', autoAction: 'hold_payout', userId: 'u1', jobId: 'j1', programId: 'prog-7', createdAt: new Date('2026-06-17T08:40:00Z') },
    { id: 'r2', type: 'welfare', severity: 'warn', reason: '소득초과경고', autoAction: 'notify_user', userId: 'u2', jobId: 'j2', programId: 'prog-7', createdAt: new Date('2026-06-17T07:00:00Z') },
    { id: 'r3', type: 'safety', severity: 'info', reason: '정보', autoAction: 'none', userId: 'u3', jobId: 'j3', programId: 'prog-7', createdAt: new Date('2026-06-17T06:00:00Z') },
  ],
};

function buildController(): DashboardController {
  const source = new FakeMetricSource(seed);
  const calc = new MetricCalculatorService(source);
  const repo = new DashboardMetricRepository(noDbPrisma());
  const cache = new MetricCacheService(new InMemoryMetricCacheAdapter(), repo, calc);
  const budget = new BudgetService(source);
  const dashboard = new DashboardService(source, cache, budget);
  return new DashboardController(dashboard);
}

const admin12: AuthUser = { id: 'admin-1', role: 'agency_admin', agencyId: 'agency-12' };

/** RBAC/기관 스코프 가드 (03_IMPL §M8.11). */
describe('requireAgency', () => {
  it('미인증 → 401', () => {
    expect(() => requireAgency(undefined)).toThrow(UnauthorizedException);
  });
  it('agencyId 미보유 → 403', () => {
    expect(() => requireAgency({ id: 'x', role: 'agency_admin', agencyId: null })).toThrow(
      ForbiddenException,
    );
  });
  it('agencyId 보유 → 반환', () => {
    expect(requireAgency(admin12)).toBe('agency-12');
  });
});

describe('DashboardController', () => {
  const ctrl = buildController();

  it('overview: 자기 기관 지표 묶음 반환', async () => {
    const res = await ctrl.overview(admin12, {});
    expect(res.agencyId).toBe('agency-12');
    expect(Object.keys(res.metrics).length).toBe(10);
    expect(res.automation).toBeDefined();
  });

  it('program: 자기 기관 사업 조회 성공(예산 분리 포함)', async () => {
    const res = await ctrl.program(admin12, 'prog-7');
    expect(res.programId).toBe('prog-7');
    expect(res.budget.supportAmount).toBe(24800000);
    expect(res.budget.employerAmount).toBe(6200000);
    expect(res.budget.executed).toBe(31000000);
    expect(res.jobs).toEqual({ open: 5, filled: 12, done: 40, cancelled: 1 });
    expect(res.ruleVersion).toBe('welfare-2026.1');
  });

  it('기관 스코프 격리: 타 기관 사업 조회 → 404(정보 노출 방지)', async () => {
    await expect(ctrl.program(admin12, 'prog-99')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('기관 스코프 격리: 존재하지 않는 사업 → 404', async () => {
    await expect(ctrl.program(admin12, 'prog-nope')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('risk-signals: severity 필터 + summary 카운트 일치', async () => {
    const res = await ctrl.riskSignals(admin12, { severity: 'block,warn', programId: 'prog-7' });
    // block + warn 만 items, summary 는 type 필터 없으니 info/warn/block 전체.
    expect(res.items.every((i) => ['block', 'warn'].includes(i.severity))).toBe(true);
    expect(res.summary).toEqual({ info: 1, warn: 1, block: 1 });
    expect(res.total).toBe(2);
  });

  it('risk-signals: type 필터 조합', async () => {
    const res = await ctrl.riskSignals(admin12, { type: 'payout', programId: 'prog-7' });
    expect(res.items.every((i) => i.type === 'payout')).toBe(true);
    expect(res.total).toBe(1);
  });
});
