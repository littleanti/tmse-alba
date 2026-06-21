/**
 * 관통 시나리오(서비스 레벨, Prisma 모킹) — 03_IMPL §M4 데모 산출물.
 *   auto-search → apply → confirm → (정원 충족) filled.
 * 단일 in-memory 저장소를 모든 서비스가 공유해 상태 전이를 실제로 관통시킨다.
 */
import { MatchService } from './match.service';
import { ApplicationService } from './application.service';
import { CandidateRepository } from './candidate.repository';
import { HardFilterService } from './scoring/hard-filter.service';
import { ScoringService } from './scoring/scoring.service';
import { StubTrustAdapter } from './adapters/stub-trust.adapter';
import { StubWelfareAdapter } from './adapters/stub-welfare.adapter';
import { SimpleMobilityEstimateAdapter } from './adapters/simple-mobility-estimate.adapter';
import type { AuthUser } from '../../common/decorators/current-user.decorator';

const SENIOR = '11111111-1111-1111-1111-111111111111';
const JOB = '22222222-2222-2222-2222-222222222222';
const SYSTEM: AuthUser = { id: 'sys', role: 'system' };

interface Store {
  jobs: Map<string, { id: string; headcount: number; status: string; workDate: Date; startTime: string; endTime: string; workType: string; wagePerDay: number; pickupRequired: boolean; intensity: string; siteLat: number; siteLng: number }>;
  apps: Map<string, Record<string, unknown>>;
  recos: Map<string, Record<string, unknown>>;
}

function makeStore(): Store {
  const jobs: Store['jobs'] = new Map();
  jobs.set(JOB, {
    id: JOB,
    headcount: 1,
    status: 'open',
    workDate: new Date('2026-06-18T00:00:00Z'),
    startTime: '07:00',
    endTime: '12:00',
    workType: 'harvest',
    wagePerDay: 90000,
    pickupRequired: false,
    intensity: 'low',
    siteLat: 36.105,
    siteLng: 127.505,
  });
  return { jobs, apps: new Map(), recos: new Map() };
}

function makePrisma(store: Store) {
  let seq = 1;
  const prisma = {
    seniorProfile: {
      findUnique: jest.fn(async () => ({
        homeLat: 36.1,
        homeLng: 127.5,
        avoidWorkTypes: [],
        mobilityPreference: 'pickup_ok',
      })),
    },
    voiceIntent: { findUnique: jest.fn(async () => null) },
    user: { findMany: jest.fn(async () => [{ id: SENIOR, name: '김영자' }]) },
    job: {
      findUnique: jest.fn(async ({ where }: { where: { id: string } }) =>
        store.jobs.get(where.id) ?? null,
      ),
      findMany: jest.fn(async ({ where }: { where?: { id?: { in: string[] }; status?: { in: string[] }; workDate?: Date } }) => {
        let rows = [...store.jobs.values()];
        if (where?.id?.in) rows = rows.filter((j) => where.id!.in.includes(j.id));
        if (where?.status?.in) rows = rows.filter((j) => where.status!.in.includes(j.status));
        if (where?.workDate) {
          const d = where.workDate.toISOString().slice(0, 10);
          rows = rows.filter((j) => j.workDate.toISOString().slice(0, 10) === d);
        }
        return rows;
      }),
      update: jest.fn(async ({ where, data }: { where: { id: string }; data: { status: string } }) => {
        const j = store.jobs.get(where.id)!;
        j.status = data.status;
        return j;
      }),
    },
    application: {
      findUnique: jest.fn(async ({ where }: { where: { id: string } }) =>
        store.apps.get(where.id) ?? null,
      ),
      findFirst: jest.fn(
        async ({ where }: { where: { jobId: string; seniorId: string; status: { in: string[] } } }) =>
          [...store.apps.values()].find(
            (a) =>
              a.jobId === where.jobId &&
              a.seniorId === where.seniorId &&
              where.status.in.includes(a.status as string),
          ) ?? null,
      ),
      findMany: jest.fn(async ({ where }: { where: { jobId?: string; seniorId?: string; status?: { in: string[] } } }) => {
        let rows = [...store.apps.values()];
        if (where.jobId) rows = rows.filter((a) => a.jobId === where.jobId);
        if (where.seniorId) rows = rows.filter((a) => a.seniorId === where.seniorId);
        if (where.status?.in) rows = rows.filter((a) => where.status!.in.includes(a.status as string));
        return rows.map((a) => ({ ...a, job: store.jobs.get(a.jobId as string) }));
      }),
      groupBy: jest.fn(async ({ where }: { where: { jobId: { in: string[] }; status: string } }) => {
        const counts = new Map<string, number>();
        for (const a of store.apps.values()) {
          if (where.jobId.in.includes(a.jobId as string) && a.status === where.status) {
            counts.set(a.jobId as string, (counts.get(a.jobId as string) ?? 0) + 1);
          }
        }
        return [...counts.entries()].map(([jobId, n]) => ({ jobId, _count: { _all: n } }));
      }),
      count: jest.fn(async ({ where }: { where: { jobId: string; status: string } }) =>
        [...store.apps.values()].filter((a) => a.jobId === where.jobId && a.status === where.status).length,
      ),
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const row = {
          id: `app-${seq++}`,
          recommendationId: null,
          cancelReason: null,
          appliedAt: new Date('2026-06-17T09:01:00Z'),
          confirmedAt: null,
          closedAt: null,
          ...data,
        };
        store.apps.set(row.id, row);
        return row;
      }),
      update: jest.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const row = store.apps.get(where.id)!;
        Object.assign(row, data);
        return row;
      }),
    },
    matchRecommendation: {
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: `reco-${seq++}`, ...data };
        store.recos.set(row.id as string, row);
        return row;
      }),
      findUnique: jest.fn(async ({ where }: { where: { id: string } }) => store.recos.get(where.id) ?? null),
      findMany: jest.fn(async ({ where }: { where: { jobId: string; status: { in: string[] } } }) =>
        [...store.recos.values()].filter(
          (r) => r.jobId === where.jobId && where.status.in.includes(r.status as string),
        ),
      ),
      update: jest.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
        const row = store.recos.get(where.id)!;
        Object.assign(row, data);
        return row;
      }),
    },
    $transaction: jest.fn(async (cb: (tx: unknown) => Promise<unknown>) => cb(prisma)),
  };
  return prisma;
}

describe('M4 관통 시나리오 (auto-search → apply → confirm → filled)', () => {
  it('단독 신청 흐름이 확정·정원충족까지 한 줄기로 관통한다', async () => {
    const store = makeStore();
    const prisma = makePrisma(store);
    const audit = { record: jest.fn(async () => undefined) };
    const events = { publish: jest.fn(async () => undefined) };
    const notifications = { notify: jest.fn(async () => undefined) };
    const jobsTransition = {
      transition: jest.fn(async (id: string, to: string) => {
        store.jobs.get(id)!.status = to;
      }),
    };

    const candidates = new CandidateRepository(prisma as never);
    const hardFilter = new HardFilterService(
      new StubTrustAdapter(),
      new StubWelfareAdapter(),
      new SimpleMobilityEstimateAdapter(),
    );
    const scoring = new ScoringService();
    const match = new MatchService(prisma as never, audit as never, candidates, hardFilter, scoring);
    const applications = new ApplicationService(
      prisma as never,
      audit as never,
      jobsTransition as never,
      events as never,
      notifications as never,
    );

    // 1) auto-search → 후보 1건 shown
    const search = await match.autoSearch(SENIOR, {
      criteria: { work_date: '2026-06-18' },
      limit: 2,
    });
    expect(search.recommendations).toHaveLength(1);
    const recoId = search.recommendationIds.get(JOB)!;
    expect(recoId).toBeDefined();

    // 2) apply → applied + reco accepted
    const applied = await applications.apply(SENIOR, JOB, recoId);
    expect(applied.status).toBe('applied');
    expect(applied.idempotent).toBe(false);
    expect(store.recos.get(recoId)!.status).toBe('accepted');

    // 3) confirm → confirmed + 정원(1) 충족 → job filled
    const confirmed = await applications.confirm(SYSTEM, applied.application_id, 'auto_capacity_rule');
    expect(confirmed.status).toBe('confirmed');
    expect(confirmed.job.confirmed_count).toBe(1);
    expect(confirmed.job.job_status).toBe('filled');
    expect(store.jobs.get(JOB)!.status).toBe('filled');

    // 이벤트 발행 확인
    expect(events.publish).toHaveBeenCalledWith('application.confirmed', expect.any(Object));
    expect(events.publish).toHaveBeenCalledWith('job.filled', expect.any(Object));
    expect(notifications.notify).toHaveBeenCalled();

    // 4) 정원 충족(filled) 후 추가 신청은 더 이상 받지 않는다(409)
    await expect(applications.apply(SENIOR, JOB, recoId)).rejects.toMatchObject({
      status: 409,
    });
  });
});
