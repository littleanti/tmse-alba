import {
  ConflictException,
  ForbiddenException,
  GoneException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ApplicationService } from './application.service';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import type { ApplicationStatus } from './enums/match.enums';

const SENIOR = 'senior-1';
const JOB = 'job-1';
const RECO = 'reco-1';
const APP = 'app-1';

const SYSTEM: AuthUser = { id: 'sys', role: 'system' };

interface AppRecord {
  id: string;
  jobId: string;
  seniorId: string;
  recommendationId: string | null;
  status: ApplicationStatus;
  cancelReason: string | null;
  appliedAt: Date;
  confirmedAt: Date | null;
  closedAt: Date | null;
}

/** In-memory Prisma 모킹: application/job/matchRecommendation + $transaction. */
function makeEnv(opts: {
  job?: { id: string; headcount: number; status: string } | null;
  apps?: AppRecord[];
  reco?: { id: string; jobId: string; seniorId: string; status: string; expiresAt: Date } | null;
}) {
  const apps: AppRecord[] = opts.apps ? [...opts.apps] : [];
  let job = opts.job === undefined ? { id: JOB, headcount: 3, status: 'matching' } : opts.job;
  const reco = opts.reco ?? null;
  let idSeq = 100;

  const prisma = {
    job: {
      findUnique: jest.fn(async ({ where }: { where: { id: string } }) =>
        job && job.id === where.id ? { ...job } : null,
      ),
      update: jest.fn(async ({ data }: { data: { status: string } }) => {
        if (job) job = { ...job, status: data.status };
        return job;
      }),
    },
    application: {
      findUnique: jest.fn(async ({ where }: { where: { id: string } }) =>
        apps.find((a) => a.id === where.id) ?? null,
      ),
      findFirst: jest.fn(
        async ({ where }: { where: { jobId: string; seniorId: string; status: { in: string[] } } }) =>
          apps.find(
            (a) =>
              a.jobId === where.jobId &&
              a.seniorId === where.seniorId &&
              where.status.in.includes(a.status),
          ) ?? null,
      ),
      create: jest.fn(async ({ data }: { data: Partial<AppRecord> }) => {
        const row: AppRecord = {
          id: `app-${idSeq++}`,
          jobId: data.jobId!,
          seniorId: data.seniorId!,
          recommendationId: data.recommendationId ?? null,
          status: (data.status as ApplicationStatus) ?? 'applied',
          cancelReason: null,
          appliedAt: new Date('2026-06-17T09:00:00Z'),
          confirmedAt: null,
          closedAt: null,
        };
        apps.push(row);
        return row;
      }),
      update: jest.fn(
        async ({ where, data }: { where: { id: string }; data: Partial<AppRecord> }) => {
          const row = apps.find((a) => a.id === where.id)!;
          Object.assign(row, data);
          return row;
        },
      ),
      count: jest.fn(
        async ({ where }: { where: { jobId: string; status: string } }) =>
          apps.filter((a) => a.jobId === where.jobId && a.status === where.status).length,
      ),
    },
    matchRecommendation: {
      findUnique: jest.fn(async ({ where }: { where: { id: string } }) =>
        reco && reco.id === where.id ? { ...reco } : null,
      ),
      update: jest.fn(async () => reco),
    },
    $transaction: jest.fn(async (cb: (tx: unknown) => Promise<unknown>) => cb(prisma)),
  };

  const audit = { record: jest.fn(async () => undefined) };
  const jobs = { transition: jest.fn(async () => undefined) };
  const events = { publish: jest.fn(async () => undefined) };
  const notifications = { notify: jest.fn(async () => undefined) };

  const service = new ApplicationService(
    prisma as never,
    audit as never,
    jobs as never,
    events as never,
    notifications as never,
  );
  return { service, prisma, audit, jobs, events, notifications, apps, get job() { return job; } };
}

function activeApp(over: Partial<AppRecord> = {}): AppRecord {
  return {
    id: APP,
    jobId: JOB,
    seniorId: SENIOR,
    recommendationId: RECO,
    status: 'applied',
    cancelReason: null,
    appliedAt: new Date('2026-06-17T09:00:00Z'),
    confirmedAt: null,
    closedAt: null,
    ...over,
  };
}

describe('ApplicationService.apply (M4 §4.2)', () => {
  it('신규 신청 → applied 생성 + 추천 accepted + 감사', async () => {
    const env = makeEnv({
      reco: {
        id: RECO,
        jobId: JOB,
        seniorId: SENIOR,
        status: 'shown',
        expiresAt: new Date(Date.now() + 60_000),
      },
    });
    const r = await env.service.apply(SENIOR, JOB, RECO);
    expect(r.status).toBe('applied');
    expect(r.idempotent).toBe(false);
    expect(env.prisma.matchRecommendation.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { status: 'accepted' } }),
    );
    expect(env.audit.record).toHaveBeenCalledWith(
      'application.applied',
      'Application',
      r.application_id,
      expect.any(Object),
      SENIOR,
    );
  });

  it('T10: 동일 공고 2회 신청 → 2번째 멱등(200, 새 Application 미생성)', async () => {
    const env = makeEnv({ apps: [activeApp({ status: 'applied' })], reco: null });
    const r = await env.service.apply(SENIOR, JOB);
    expect(r.idempotent).toBe(true);
    expect(r.application_id).toBe(APP);
    expect(env.prisma.application.create).not.toHaveBeenCalled();
  });

  it('T11: 추천 만료(expires_at 경과) → 410 Gone', async () => {
    const env = makeEnv({
      reco: {
        id: RECO,
        jobId: JOB,
        seniorId: SENIOR,
        status: 'shown',
        expiresAt: new Date(Date.now() - 1000),
      },
    });
    await expect(env.service.apply(SENIOR, JOB, RECO)).rejects.toBeInstanceOf(GoneException);
  });

  it('공고 없음 → 404', async () => {
    const env = makeEnv({ job: null });
    await expect(env.service.apply(SENIOR, JOB)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('공고 마감(filled) → 409', async () => {
    const env = makeEnv({ job: { id: JOB, headcount: 3, status: 'filled' } });
    await expect(env.service.apply(SENIOR, JOB)).rejects.toBeInstanceOf(ConflictException);
  });
});

describe('ApplicationService.confirm (M4 §4.3)', () => {
  it('applied → confirmed (여석 있음), 이벤트·알림 발행', async () => {
    const env = makeEnv({
      job: { id: JOB, headcount: 3, status: 'matching' },
      apps: [activeApp({ status: 'applied' })],
    });
    const r = await env.service.confirm(SYSTEM, APP, 'auto_capacity_rule');
    expect(r.status).toBe('confirmed');
    expect(r.job.confirmed_count).toBe(1);
    expect(r.job.job_status).toBe('matching'); // 아직 정원 미충족
    expect(env.events.publish).toHaveBeenCalledWith(
      'application.confirmed',
      expect.objectContaining({ applicationId: APP }),
    );
    expect(env.notifications.notify).toHaveBeenCalled();
    expect(env.jobs.transition).not.toHaveBeenCalled();
  });

  it('정원 충족 시 Job.status=filled 전이 + job.filled 이벤트', async () => {
    const env = makeEnv({
      job: { id: JOB, headcount: 1, status: 'matching' },
      apps: [activeApp({ status: 'applied' })],
    });
    const r = await env.service.confirm(SYSTEM, APP);
    expect(r.status).toBe('confirmed');
    expect(r.job.job_status).toBe('filled');
    expect(env.jobs.transition).toHaveBeenCalledWith(JOB, 'filled', 'match');
    expect(env.events.publish).toHaveBeenCalledWith(
      'job.filled',
      expect.objectContaining({ jobId: JOB }),
    );
  });

  it('T9: headcount=1, 이미 1명 confirmed 인 상태에서 또 confirm → 409 + cancel_reason=capacity_full', async () => {
    const env = makeEnv({
      job: { id: JOB, headcount: 1, status: 'matching' },
      apps: [
        activeApp({ id: 'a-confirmed', seniorId: 's-other', status: 'confirmed' }),
        activeApp({ id: APP, status: 'applied' }),
      ],
    });
    await expect(env.service.confirm(SYSTEM, APP)).rejects.toBeInstanceOf(ConflictException);
    const cancelled = env.apps.find((a) => a.id === APP)!;
    expect(cancelled.status).toBe('cancelled');
    expect(cancelled.cancelReason).toBe('capacity_full');
  });

  it('이미 confirmed 면 멱등 반환(정원 재검 없이 현황)', async () => {
    const env = makeEnv({
      job: { id: JOB, headcount: 3, status: 'matching' },
      apps: [activeApp({ status: 'confirmed', confirmedAt: new Date('2026-06-17T09:01:00Z') })],
    });
    const r = await env.service.confirm(SYSTEM, APP);
    expect(r.status).toBe('confirmed');
    expect(env.jobs.transition).not.toHaveBeenCalled();
  });

  it('T14: 비허용 전이(cancelled → confirmed) → 422', async () => {
    const env = makeEnv({
      job: { id: JOB, headcount: 3, status: 'matching' },
      apps: [activeApp({ status: 'cancelled' })],
    });
    await expect(env.service.confirm(SYSTEM, APP)).rejects.toBeInstanceOf(
      UnprocessableEntityException,
    );
  });

  it('신청 없음 → 404', async () => {
    const env = makeEnv({ apps: [] });
    await expect(env.service.confirm(SYSTEM, 'missing')).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('ApplicationService.cancel (시니어 본인 취소)', () => {
  const SENIOR_ACTOR: AuthUser = { id: SENIOR, role: 'senior' };

  it('applied → cancelled (senior_cancel·closedAt·감사·이벤트)', async () => {
    const env = makeEnv({ apps: [activeApp({ status: 'applied' })] });
    const r = await env.service.cancel(SENIOR_ACTOR, APP);
    expect(r.applicationId).toBe(APP);
    expect(r.status).toBe('cancelled');
    expect(r.cancelReason).toBe('senior_cancel');
    expect(typeof r.closedAt).toBe('string');
    const row = env.apps.find((a) => a.id === APP)!;
    expect(row.status).toBe('cancelled');
    expect(row.cancelReason).toBe('senior_cancel');
    expect(row.closedAt).toBeInstanceOf(Date);
    expect(env.audit.record).toHaveBeenCalledWith(
      'application.cancelled',
      'Application',
      APP,
      expect.any(Object),
      SENIOR,
    );
    expect(env.events.publish).toHaveBeenCalledWith(
      'application.cancelled',
      expect.objectContaining({ applicationId: APP }),
    );
  });

  it('confirmed → cancelled (확정 상태에서도 본인 취소 허용)', async () => {
    const env = makeEnv({
      apps: [activeApp({ status: 'confirmed', confirmedAt: new Date('2026-06-17T09:01:00Z') })],
    });
    const r = await env.service.cancel(SENIOR_ACTOR, APP, 'sick');
    expect(r.status).toBe('cancelled');
    expect(r.cancelReason).toBe('senior_cancel');
    expect(env.apps.find((a) => a.id === APP)!.status).toBe('cancelled');
  });

  it('본인 아님(seniorId !== actor.id) → 403', async () => {
    const env = makeEnv({ apps: [activeApp({ seniorId: 'someone-else', status: 'applied' })] });
    await expect(env.service.cancel(SENIOR_ACTOR, APP)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('신청 없음 → 404', async () => {
    const env = makeEnv({ apps: [] });
    await expect(env.service.cancel(SENIOR_ACTOR, 'missing')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('이미 cancelled → 멱등 200 동일 반환(재기록·이벤트 없음)', async () => {
    const env = makeEnv({
      apps: [
        activeApp({
          status: 'cancelled',
          cancelReason: 'senior_cancel',
          closedAt: new Date('2026-06-18T09:00:00Z'),
        }),
      ],
    });
    const r = await env.service.cancel(SENIOR_ACTOR, APP);
    expect(r.status).toBe('cancelled');
    expect(r.cancelReason).toBe('senior_cancel');
    expect(r.closedAt).toBe(new Date('2026-06-18T09:00:00Z').toISOString());
    expect(env.prisma.application.update).not.toHaveBeenCalled();
    expect(env.audit.record).not.toHaveBeenCalled();
    expect(env.events.publish).not.toHaveBeenCalled();
  });

  it('종단(completed → cancelled) → 409', async () => {
    const env = makeEnv({ apps: [activeApp({ status: 'completed' })] });
    await expect(env.service.cancel(SENIOR_ACTOR, APP)).rejects.toBeInstanceOf(ConflictException);
  });

  it('종단(no_show → cancelled) → 409', async () => {
    const env = makeEnv({ apps: [activeApp({ status: 'no_show' })] });
    await expect(env.service.cancel(SENIOR_ACTOR, APP)).rejects.toBeInstanceOf(ConflictException);
  });
});
