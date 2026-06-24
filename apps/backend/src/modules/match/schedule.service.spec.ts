import { ScheduleService } from './schedule.service';

const SENIOR = 'senior-1';
const OTHER = 'senior-2';

interface AppRecord {
  id: string;
  jobId: string;
  seniorId: string;
  status: string;
  appliedAt: Date;
  confirmedAt: Date | null;
}

interface JobRecord {
  id: string;
  title: string;
  workType: string;
  workDate: Date | string;
  startTime: string;
  endTime: string;
  wagePerDay: number;
  pickupRequired: boolean;
  siteAddress: string | null;
}

/** In-memory Prisma 모킹: application.findMany + job.findMany (recommendations.service 조인 패턴 동일). */
function makeEnv(opts: { apps: AppRecord[]; jobs: JobRecord[] }) {
  const apps = [...opts.apps];
  const jobs = [...opts.jobs];

  const prisma = {
    application: {
      findMany: jest.fn(
        async ({
          where,
        }: {
          where: { seniorId: string; status: { in: string[] } };
        }) =>
          apps.filter(
            (a) => a.seniorId === where.seniorId && where.status.in.includes(a.status),
          ),
      ),
    },
    job: {
      findMany: jest.fn(async ({ where }: { where: { id: { in: string[] } } }) =>
        jobs.filter((j) => where.id.in.includes(j.id)),
      ),
    },
  };

  const service = new ScheduleService(prisma as never);
  return { service, prisma };
}

function job(over: Partial<JobRecord> = {}): JobRecord {
  return {
    id: 'job-1',
    title: '딸기 수확',
    workType: 'harvest',
    workDate: new Date('2026-07-01T00:00:00Z'),
    startTime: '09:00',
    endTime: '13:00',
    wagePerDay: 80000,
    pickupRequired: true,
    siteAddress: '경북 ...',
    ...over,
  };
}

function app(over: Partial<AppRecord> = {}): AppRecord {
  return {
    id: 'app-1',
    jobId: 'job-1',
    seniorId: SENIOR,
    status: 'applied',
    appliedAt: new Date('2026-06-20T09:00:00Z'),
    confirmedAt: null,
    ...over,
  };
}

describe('ScheduleService.listMine (시니어 내 일정)', () => {
  it('본인 applied/confirmed 만 + job 조인 매핑(N+1 금지: job.findMany 1회)', async () => {
    const env = makeEnv({
      apps: [
        app({ id: 'a1', jobId: 'j1', status: 'applied' }),
        app({
          id: 'a2',
          jobId: 'j2',
          status: 'confirmed',
          confirmedAt: new Date('2026-06-21T10:00:00Z'),
        }),
      ],
      jobs: [
        job({ id: 'j1', title: '수확', workDate: new Date('2026-07-02T00:00:00Z') }),
        job({ id: 'j2', title: '선별', workDate: new Date('2026-07-03T00:00:00Z') }),
      ],
    });

    const r = await env.service.listMine(SENIOR);

    expect(r.applications).toHaveLength(2);
    expect(env.prisma.job.findMany).toHaveBeenCalledTimes(1); // 조인 1회
    expect(env.prisma.application.findMany).toHaveBeenCalledWith({
      where: { seniorId: SENIOR, status: { in: ['applied', 'confirmed'] } },
    });
    const first = r.applications[0];
    expect(first.job.workDate).toBe('2026-07-02'); // YYYY-MM-DD 변환
    expect(first.job.title).toBe('수확');
  });

  it('confirmed 항목은 confirmedAt 채움, applied 항목은 null', async () => {
    const env = makeEnv({
      apps: [
        app({
          id: 'a2',
          jobId: 'j2',
          status: 'confirmed',
          confirmedAt: new Date('2026-06-21T10:00:00Z'),
        }),
        app({ id: 'a1', jobId: 'j1', status: 'applied' }),
      ],
      jobs: [
        job({ id: 'j1', workDate: new Date('2026-07-05T00:00:00Z') }),
        job({ id: 'j2', workDate: new Date('2026-07-06T00:00:00Z') }),
      ],
    });

    const r = await env.service.listMine(SENIOR);
    const applied = r.applications.find((i) => i.applicationId === 'a1')!;
    const confirmed = r.applications.find((i) => i.applicationId === 'a2')!;
    expect(applied.confirmedAt).toBeNull();
    expect(confirmed.confirmedAt).toBe(new Date('2026-06-21T10:00:00Z').toISOString());
  });

  it('정렬: workDate asc → startTime asc', async () => {
    const env = makeEnv({
      apps: [
        app({ id: 'a-late', jobId: 'j-late' }),
        app({ id: 'a-early', jobId: 'j-early' }),
        app({ id: 'a-same-late', jobId: 'j-same-late' }),
      ],
      jobs: [
        job({ id: 'j-late', workDate: new Date('2026-07-10T00:00:00Z'), startTime: '08:00' }),
        job({ id: 'j-early', workDate: new Date('2026-07-01T00:00:00Z'), startTime: '09:00' }),
        // 같은 날짜(j-early 와 동일)인데 더 늦은 시작 시간 → j-early 다음
        job({ id: 'j-same-late', workDate: new Date('2026-07-01T00:00:00Z'), startTime: '14:00' }),
      ],
    });

    const r = await env.service.listMine(SENIOR);
    expect(r.applications.map((i) => i.applicationId)).toEqual([
      'a-early', // 07-01 09:00
      'a-same-late', // 07-01 14:00
      'a-late', // 07-10 08:00
    ]);
  });

  it('다른 사람(seniorId 불일치) 신청은 반환하지 않는다', async () => {
    const env = makeEnv({
      apps: [app({ id: 'mine', seniorId: SENIOR }), app({ id: 'theirs', seniorId: OTHER })],
      jobs: [job({ id: 'job-1' })],
    });
    const r = await env.service.listMine(SENIOR);
    expect(r.applications.map((i) => i.applicationId)).toEqual(['mine']);
  });

  it('활성 신청 없음 → 빈 배열(job 조회 스킵)', async () => {
    const env = makeEnv({ apps: [], jobs: [job()] });
    const r = await env.service.listMine(SENIOR);
    expect(r.applications).toEqual([]);
    expect(env.prisma.job.findMany).not.toHaveBeenCalled();
  });
});
