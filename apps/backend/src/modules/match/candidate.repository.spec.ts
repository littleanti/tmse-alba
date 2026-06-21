import { CandidateRepository } from './candidate.repository';
import { haversine } from '../job/job.geo';
import type { ResolvedCriteria } from './scoring/criteria-resolver';

const SENIOR = 'senior-1';
const HOME = { lat: 36.1, lng: 127.5 };

function baseCriteria(over: Partial<ResolvedCriteria> = {}): ResolvedCriteria {
  return {
    workDate: '2026-06-18',
    timeWindow: 'any',
    workTypes: [],
    maxDistanceM: 8000,
    needsPickup: false,
    avoidWorkTypes: [],
    ...over,
  };
}

function jobRow(over: Record<string, unknown> = {}) {
  return {
    id: 'j1',
    workType: 'harvest',
    wagePerDay: 90000,
    workDate: new Date('2026-06-18T00:00:00Z'),
    startTime: '07:00',
    endTime: '12:00',
    headcount: 3,
    pickupRequired: false,
    intensity: 'low',
    siteLat: 36.12,
    siteLng: 127.52,
    status: 'open',
    ...over,
  };
}

function makeRepo(opts: {
  jobs: Record<string, unknown>[];
  activeApps?: Array<{ jobId: string; status: string; job: Record<string, unknown> }>;
  confirmed?: Array<{ jobId: string; _count: { _all: number } }>;
}) {
  const prisma = {
    job: { findMany: jest.fn(async () => opts.jobs) },
    application: {
      findMany: jest.fn(async () => opts.activeApps ?? []),
      groupBy: jest.fn(async () => opts.confirmed ?? []),
    },
  };
  return { repo: new CandidateRepository(prisma as never), prisma };
}

describe('CandidateRepository.findCandidates (M4 §6 1차 후보)', () => {
  it('기본: 적격 후보를 JobView 로 반환(거리 부착)', async () => {
    const { repo } = makeRepo({ jobs: [jobRow()] });
    const out = await repo.findCandidates(SENIOR, HOME, baseCriteria());
    expect(out).toHaveLength(1);
    expect(out[0].jobId).toBe('j1');
    expect(out[0].distanceM).toBe(Math.round(haversine(HOME, { lat: 36.12, lng: 127.52 })));
  });

  it('T1: 거리 경계 — max_distance_m 이내 포함, 초과 제외', async () => {
    // 자택 바로 위 좌표로 거리 조정. site 를 멀리 둬 8km 초과로 만든다.
    const far = jobRow({ id: 'far', siteLat: 36.5, siteLng: 127.9 });
    const near = jobRow({ id: 'near', siteLat: 36.105, siteLng: 127.505 });
    const { repo } = makeRepo({ jobs: [far, near] });
    const out = await repo.findCandidates(SENIOR, HOME, baseCriteria({ maxDistanceM: 8000 }));
    const ids = out.map((c) => c.jobId);
    expect(ids).toContain('near');
    expect(ids).not.toContain('far');
  });

  it('T3: 같은 날 활성 신청과 시간 충돌 → 제외', async () => {
    const { repo } = makeRepo({
      jobs: [jobRow({ startTime: '11:00', endTime: '15:00' })],
      activeApps: [
        {
          jobId: 'other',
          status: 'confirmed',
          job: { workDate: new Date('2026-06-18T00:00:00Z'), startTime: '07:00', endTime: '12:00' },
        },
      ],
    });
    const out = await repo.findCandidates(SENIOR, HOME, baseCriteria());
    expect(out).toHaveLength(0);
  });

  it('T4: 시간 비충돌(12:00–16:00) → 포함', async () => {
    const { repo } = makeRepo({
      jobs: [jobRow({ startTime: '12:00', endTime: '16:00' })],
      activeApps: [
        {
          jobId: 'other',
          status: 'confirmed',
          job: { workDate: new Date('2026-06-18T00:00:00Z'), startTime: '07:00', endTime: '12:00' },
        },
      ],
    });
    const out = await repo.findCandidates(SENIOR, HOME, baseCriteria());
    expect(out).toHaveLength(1);
  });

  it('T5: 회피 작업 → 제외', async () => {
    const { repo } = makeRepo({ jobs: [jobRow({ workType: 'harvest' })] });
    const out = await repo.findCandidates(SENIOR, HOME, baseCriteria({ avoidWorkTypes: ['harvest'] }));
    expect(out).toHaveLength(0);
  });

  it('정원 마감(confirmed == headcount) → 제외', async () => {
    const { repo } = makeRepo({
      jobs: [jobRow({ headcount: 1 })],
      confirmed: [{ jobId: 'j1', _count: { _all: 1 } }],
    });
    const out = await repo.findCandidates(SENIOR, HOME, baseCriteria());
    expect(out).toHaveLength(0);
  });

  it('요청 work_types 로 좁히면 그 외 작업 제외', async () => {
    const { repo } = makeRepo({
      jobs: [jobRow({ id: 'a', workType: 'harvest' }), jobRow({ id: 'b', workType: 'cleaning' })],
    });
    const out = await repo.findCandidates(SENIOR, HOME, baseCriteria({ workTypes: ['cleaning'] }));
    expect(out.map((c) => c.jobId)).toEqual(['b']);
  });
});
