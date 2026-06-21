import { MetricCacheService } from './metric-cache.service';
import { MetricCalculatorService } from './metric-calculator.service';
import { DashboardMetricRepository } from '../dashboard-metric.repository';
import { InMemoryMetricCacheAdapter } from '../adapters/in-memory-metric-cache.adapter';
import { FakeMetricSource, type FakeSeed } from '../testing/fake-metric-source';
import { dayPeriod } from '../domain/period';
import type { PrismaService } from '../../../common/prisma/prisma.service';

/** DB 없는 환경: 모든 prisma 호출을 거부해 메모리 폴백 경로를 강제. */
function noDbPrisma(): PrismaService {
  const reject = () => Promise.reject(new Error('no db'));
  return {
    dashboardMetric: { findFirst: reject, findMany: reject, create: reject, update: reject },
  } as unknown as PrismaService;
}

const period = dayPeriod(new Date('2026-06-17T05:00:00Z'), 'daily');

function buildSeed(payoutPaid: number): FakeSeed {
  return {
    programs: [
      {
        id: 'prog-7',
        agencyId: 'agency-12',
        programName: 'P',
        budgetCode: 'B',
        periodStart: new Date('2026-09-01'),
        periodEnd: new Date('2026-11-30'),
        supportPolicy: {},
        ruleVersion: 'welfare-2026.1',
        budgetTotal: 100000000,
      },
    ],
    countsByScopeKey: {
      'agency-12:all': {
        payouts: { paid: payoutPaid, pending: 0, failed: 1, held: 0, requested: 50 },
      },
    },
  };
}

/** 캐시 무효화/계층 (03_IMPL §M8.11 "캐시"). */
describe('MetricCacheService', () => {
  it('첫 조회는 miss(원천 산출), 두번째는 hit(캐시)', async () => {
    const cache = new InMemoryMetricCacheAdapter();
    const repo = new DashboardMetricRepository(noDbPrisma());
    const calc = new MetricCalculatorService(new FakeMetricSource(buildSeed(49)));
    const svc = new MetricCacheService(cache, repo, calc);

    const first = await svc.getMetrics('agency-12', null, period);
    expect(first.cache.hit).toBe(false);
    expect(first.bundle.payout_success_rate.value).toBe(+(49 / 50).toFixed(4));

    const second = await svc.getMetrics('agency-12', null, period);
    expect(second.cache.hit).toBe(true);
  });

  it('Payout 무효화 후 재조회 → 재산출(최신 지급 성공률 반영)', async () => {
    const cache = new InMemoryMetricCacheAdapter();
    const repo = new DashboardMetricRepository(noDbPrisma());
    const seedRef = buildSeed(49);
    const source = new FakeMetricSource(seedRef);
    const calc = new MetricCalculatorService(source);
    const svc = new MetricCacheService(cache, repo, calc);

    const first = await svc.getMetrics('agency-12', null, period);
    expect(first.bundle.payout_success_rate.value).toBe(0.98);

    // 지급 성공 수 변동(48→실패 발생) 시뮬레이션: 시드 카운트 변경.
    seedRef.countsByScopeKey!['agency-12:all']!.payouts = {
      paid: 40,
      pending: 0,
      failed: 10,
      held: 0,
      requested: 50,
    };

    // 무효화 전에는 stale hit.
    const stale = await svc.getMetrics('agency-12', null, period);
    expect(stale.cache.hit).toBe(true);
    expect(stale.bundle.payout_success_rate.value).toBe(0.98);

    // 이벤트 무효화 후 재조회 → 미스 재산출.
    await svc.invalidate('agency-12', null);
    const fresh = await svc.getMetrics('agency-12', null, period);
    expect(fresh.cache.hit).toBe(false);
    expect(fresh.bundle.payout_success_rate.value).toBe(+(40 / 50).toFixed(4));
  });

  it('사업 무효화 시 기관 전체 롤업 캐시도 함께 무효화', async () => {
    const cache = new InMemoryMetricCacheAdapter();
    const repo = new DashboardMetricRepository(noDbPrisma());
    const calc = new MetricCalculatorService(new FakeMetricSource(buildSeed(49)));
    const svc = new MetricCacheService(cache, repo, calc);

    await svc.getMetrics('agency-12', null, period); // 기관 전체 캐시 채움
    await svc.getMetrics('agency-12', 'prog-7', period); // 사업 캐시 채움

    await svc.invalidate('agency-12', 'prog-7');

    const agencyAfter = await svc.getMetrics('agency-12', null, period);
    expect(agencyAfter.cache.hit).toBe(false); // 기관 전체도 무효화됨
  });
});
