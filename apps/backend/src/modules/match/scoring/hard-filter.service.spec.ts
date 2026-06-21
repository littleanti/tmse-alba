import { HardFilterService } from './hard-filter.service';
import type { JobView } from './job-view';
import type { TrustPort, TrustSnapshot } from '../ports/trust.port';
import type { WelfarePort, WelfareSnapshot } from '../ports/welfare.port';
import type {
  MobilityEstimatePort,
  MobilityEstimateResult,
} from '../ports/mobility-estimate.port';

const SENIOR = 'senior-1';
const HOME = { lat: 36.1, lng: 127.5 };

function job(over: Partial<JobView> = {}): JobView {
  return {
    jobId: 'j1',
    workType: 'harvest',
    wagePerDay: 90000,
    workDate: '2026-06-18',
    startTime: '07:00',
    endTime: '12:00',
    headcount: 3,
    pickupRequired: false,
    workIntensity: 'low',
    siteLat: 36.12,
    siteLng: 127.52,
    distanceM: 3000,
    ...over,
  };
}

function makeService(opts: {
  trust?: Partial<TrustSnapshot>;
  welfare?: Partial<WelfareSnapshot>;
  mobility?: Partial<MobilityEstimateResult>;
}) {
  const trust: TrustPort = {
    getSnapshot: jest.fn(
      async (): Promise<TrustSnapshot> => ({
        score: 0.7,
        band: 'mid',
        isRestricted: false,
        ...opts.trust,
      }),
    ),
  };
  const welfare: WelfarePort = {
    getSnapshot: jest.fn(
      async (): Promise<WelfareSnapshot> => ({
        safetyScore: 0.65,
        isBlocked: false,
        ruleVersion: 'stub',
        ...opts.welfare,
      }),
    ),
  };
  const mobility: MobilityEstimatePort = {
    estimate: jest.fn(
      async (): Promise<MobilityEstimateResult> => ({
        distanceM: 3000,
        reachable: true,
        ...opts.mobility,
      }),
    ),
  };
  return new HardFilterService(trust, welfare, mobility);
}

describe('HardFilterService (M4 §6 포트 후처리)', () => {
  it('기본 스텁: 모든 후보 통과 + 포트 스냅샷 부착', async () => {
    const svc = makeService({});
    const out = await svc.filter(SENIOR, HOME, [job()]);
    expect(out).toHaveLength(1);
    expect(out[0]._trust.score).toBe(0.7);
    expect(out[0]._welfare.safetyScore).toBe(0.65);
    expect(out[0]._mobility.reachable).toBe(true);
  });

  it('T7: 신뢰 제한(isRestricted=true) → 전면 차단 []', async () => {
    const svc = makeService({ trust: { isRestricted: true } });
    const out = await svc.filter(SENIOR, HOME, [job(), job({ jobId: 'j2' })]);
    expect(out).toEqual([]);
  });

  it('T6: 복지 차단(isBlocked=true) → 해당 후보 제외', async () => {
    const svc = makeService({ welfare: { isBlocked: true } });
    const out = await svc.filter(SENIOR, HOME, [job()]);
    expect(out).toEqual([]);
  });

  it('통근 도달 불가(reachable=false) → 해당 후보 제외', async () => {
    const svc = makeService({ mobility: { reachable: false } });
    const out = await svc.filter(SENIOR, HOME, [job()]);
    expect(out).toEqual([]);
  });
});
