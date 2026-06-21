import { ForbiddenException, NotFoundException } from '@nestjs/common';
import type { Response } from 'express';
import { ReportsController } from './reports.controller';
import { ReportBuilderService } from '../services/report-builder.service';
import { ReportExportService } from '../services/report-export.service';
import { DashboardService } from '../services/dashboard.service';
import { MetricCalculatorService } from '../services/metric-calculator.service';
import { MetricCacheService } from '../services/metric-cache.service';
import { BudgetService } from '../services/budget.service';
import { DashboardMetricRepository } from '../dashboard-metric.repository';
import { InMemoryMetricCacheAdapter } from '../adapters/in-memory-metric-cache.adapter';
import { LocalObjectStorageAdapter } from '../adapters/local-object-storage.adapter';
import { FakeMetricSource, type FakeSeed } from '../testing/fake-metric-source';
import type { AuthUser } from '../../../common/decorators/current-user.decorator';
import type { AuditService } from '../../audit/audit.service';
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
      periodStart: new Date('2026-06-01'),
      periodEnd: new Date('2026-06-30'),
      supportPolicy: {},
      ruleVersion: 'welfare-2026.1',
      budgetTotal: 100000000,
    },
    {
      id: 'prog-99',
      agencyId: 'agency-OTHER',
      programName: 'P99',
      budgetCode: 'B99',
      periodStart: new Date('2026-06-01'),
      periodEnd: new Date('2026-06-30'),
      supportPolicy: {},
      ruleVersion: null,
      budgetTotal: 1,
    },
  ],
  payoutsByProgram: {
    'prog-7': [{ status: 'paid', supportAmount: 24800000, employerAmount: 6200000 }],
  },
  countsByScopeKey: {
    'agency-12:prog-7': {
      participants: 118,
      payouts: { paid: 49, pending: 0, failed: 1, held: 0, requested: 50 },
    },
  },
};

function fakeRes(): Response {
  const headers: Record<string, string> = {};
  return {
    setHeader: (k: string, v: string) => {
      headers[k] = v;
    },
    getHeader: (k: string) => headers[k],
  } as unknown as Response;
}

function build() {
  const source = new FakeMetricSource(seed);
  const calc = new MetricCalculatorService(source);
  const repo = new DashboardMetricRepository(noDbPrisma());
  const cache = new MetricCacheService(new InMemoryMetricCacheAdapter(), repo, calc);
  const budget = new BudgetService(source);
  const dashboard = new DashboardService(source, cache, budget);
  const builder = new ReportBuilderService(source, calc);
  const audit = { record: jest.fn(async () => undefined) } as unknown as AuditService;
  const exporter = new ReportExportService(new LocalObjectStorageAdapter(), audit);
  return new ReportsController(builder, exporter, dashboard);
}

const admin12: AuthUser = { id: 'admin-1', role: 'agency_admin', agencyId: 'agency-12' };

/** reports RBAC/스코프/export (03_IMPL §M8.11). */
describe('ReportsController', () => {
  const ctrl = build();

  it('monthly: 자기 기관 사업 월간 리포트', async () => {
    const r = await ctrl.monthly(admin12, { programId: 'prog-7', year: 2026, month: 6 } as never);
    expect(r.reportId).toBe('rpt_2026-06_progprog-7');
    expect(r.kpis.participant_count).toBe(118);
  });

  it('monthly: 타기관 사업 → 403(기관 스코프)', async () => {
    await expect(
      ctrl.monthly(admin12, { programId: 'prog-99', year: 2026, month: 6 } as never),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('export: csv 다운로드 헤더 + 서명 URL 헤더', async () => {
    const res = fakeRes();
    const body = await ctrl.export(
      admin12,
      { programId: 'prog-7', year: 2026, month: 6, format: 'csv' } as never,
      res,
    );
    expect(Buffer.isBuffer(body)).toBe(true);
    expect(res.getHeader('Content-Type')).toBe('text/csv; charset=utf-8');
    expect(String(res.getHeader('Content-Disposition'))).toContain('attachment');
    expect(String(res.getHeader('X-Download-Url'))).toContain('sig=');
  });

  it('export: pdf 포맷', async () => {
    const res = fakeRes();
    const body = await ctrl.export(
      admin12,
      { programId: 'prog-7', year: 2026, month: 6, format: 'pdf' } as never,
      res,
    );
    expect(res.getHeader('Content-Type')).toBe('application/pdf');
    expect(body.toString('latin1').startsWith('%PDF')).toBe(true);
  });

  it('export: 존재하지 않는 reportId → 404', async () => {
    const res = fakeRes();
    await expect(
      ctrl.export(admin12, { reportId: 'rpt_2026-06_prognope', format: 'csv' } as never, res),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('export: 타기관 사업 reportId → 403', async () => {
    const res = fakeRes();
    await expect(
      ctrl.export(admin12, { reportId: 'rpt_2026-06_progprog-99', format: 'csv' } as never, res),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});
