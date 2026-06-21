import { MetricRollupService } from './metric-rollup.service';
import { MetricCalculatorService } from './metric-calculator.service';
import { DashboardMetricRepository } from '../dashboard-metric.repository';
import { InMemoryRollupSchedulerAdapter } from '../adapters/in-memory-rollup-scheduler.adapter';
import { FakeMetricSource, type FakeSeed } from '../testing/fake-metric-source';
import { METRIC_KEYS } from '../domain/metrics.calc';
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
    'agency-12:prog-7': {
      payouts: { paid: 49, pending: 0, failed: 0, held: 0, requested: 50 },
      participants: 118,
    },
  },
};

const now = new Date('2026-06-17T05:00:00Z');

/** 멱등 롤업 (03_IMPL §M8.11 "멱등 롤업"). */
describe('MetricRollupService', () => {
  function build() {
    const scheduler = new InMemoryRollupSchedulerAdapter();
    const source = new FakeMetricSource(seed);
    const calc = new MetricCalculatorService(source);
    const repo = new DashboardMetricRepository(noDbPrisma());
    const svc = new MetricRollupService(scheduler, source, calc, repo);
    return { svc, repo, scheduler };
  }

  it('같은 기간 롤업 2회 실행 시 DashboardMetric 행 중복 없음', async () => {
    const { svc, repo } = build();
    await svc.runRollup('interval', now);
    const afterFirst = repo.countStored();
    expect(afterFirst).toBeGreaterThan(0);

    await svc.runRollup('interval', now);
    const afterSecond = repo.countStored();

    // 멱등: 같은 (agency, program, metric, period) 키는 덮어쓰므로 행 수 동일.
    expect(afterSecond).toBe(afterFirst);
  });

  it('interval 롤업은 realtime+daily 2기간 × (기관전체+사업) × 10지표 행 생성', async () => {
    const { svc, repo } = build();
    await svc.runRollup('interval', now);
    // 2 periods × 2 scopes(all + prog-7) × 10 metrics = 40
    expect(repo.countStored()).toBe(2 * 2 * METRIC_KEYS.length);
  });

  it('onModuleInit 가 스케줄러에 핸들러 등록 후 start', () => {
    const { svc, scheduler } = build();
    const reg = jest.spyOn(scheduler, 'register');
    const start = jest.spyOn(scheduler, 'start');
    svc.onModuleInit();
    expect(reg).toHaveBeenCalled();
    expect(start).toHaveBeenCalled();
  });

  it('scheduler.tick 이 등록된 핸들러(runRollup)를 구동', async () => {
    const { svc, scheduler, repo } = build();
    svc.onModuleInit();
    await scheduler.tick('interval');
    expect(repo.countStored()).toBeGreaterThan(0);
  });
});
