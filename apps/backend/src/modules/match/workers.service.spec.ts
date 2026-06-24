import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { WorkersService } from './workers.service';
import type { AuthUser } from '../../common/decorators/current-user.decorator';

const EMPLOYER_ID = '11111111-1111-1111-1111-111111111111';
const OTHER_EMPLOYER_ID = '22222222-2222-2222-2222-222222222222';
const JOB_ID = '33333333-3333-3333-3333-333333333333';
const APP_1 = 'a1111111-1111-1111-1111-111111111111';
const APP_2 = 'a2222222-2222-2222-2222-222222222222';
const SENIOR_1 = 's1111111-1111-1111-1111-111111111111';
const SENIOR_2 = 's2222222-2222-2222-2222-222222222222';

function asActor(role: AuthUser['role'], id: string): AuthUser {
  return { id, role };
}

interface MockOpts {
  job?: Record<string, unknown> | null;
  apps?: Record<string, unknown>[];
  users?: Record<string, unknown>[];
  proofs?: Record<string, unknown>[];
}

function makePrisma(opts: MockOpts = {}) {
  const findManyApp = jest.fn(async () => opts.apps ?? []);
  return {
    _findManyApp: findManyApp,
    job: {
      findUnique: jest.fn(async () => opts.job ?? null),
    },
    application: {
      findMany: findManyApp,
    },
    user: {
      findMany: jest.fn(async () => opts.users ?? []),
    },
    workCompletionProof: {
      findMany: jest.fn(async () => opts.proofs ?? []),
    },
  };
}

function svc(prisma: ReturnType<typeof makePrisma>) {
  return new WorkersService(prisma as never);
}

const jobRow = { id: JOB_ID, employerId: EMPLOYER_ID, headcount: 2 };

describe('WorkersService.forJob', () => {
  it('없는 공고 → 404', async () => {
    const prisma = makePrisma({ job: null });
    await expect(
      svc(prisma).forJob(JOB_ID, asActor('employer', EMPLOYER_ID)),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('타 employer → 403 (가시성)', async () => {
    const prisma = makePrisma({ job: jobRow });
    await expect(
      svc(prisma).forJob(JOB_ID, asActor('employer', OTHER_EMPLOYER_ID)),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('senior → 403 (역할 불가)', async () => {
    const prisma = makePrisma({ job: jobRow });
    await expect(
      svc(prisma).forJob(JOB_ID, asActor('senior', SENIOR_1)),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('confirmed/completed/no_show 만 + confirmedAt asc 로 쿼리', async () => {
    const prisma = makePrisma({ job: jobRow, apps: [] });
    await svc(prisma).forJob(JOB_ID, asActor('employer', EMPLOYER_ID));
    expect(prisma._findManyApp).toHaveBeenCalledWith({
      where: { jobId: JOB_ID, status: { in: ['confirmed', 'completed', 'no_show'] } },
      orderBy: { confirmedAt: 'asc' },
    });
  });

  it('PII 마스킹 + proof 있음/없음 매핑 + confirmedCount', async () => {
    const prisma = makePrisma({
      job: jobRow,
      apps: [
        {
          id: APP_1,
          seniorId: SENIOR_1,
          status: 'completed',
          confirmedAt: new Date('2026-06-20T07:00:00Z'),
        },
        {
          id: APP_2,
          seniorId: SENIOR_2,
          status: 'confirmed',
          confirmedAt: new Date('2026-06-20T08:00:00Z'),
        },
      ],
      users: [
        { id: SENIOR_1, name: '김갑수' },
        { id: SENIOR_2, name: '이순자' },
      ],
      proofs: [{ applicationId: APP_1, status: 'verified', verificationScore: 0.876 }],
    });
    const res = await svc(prisma).forJob(JOB_ID, asActor('employer', EMPLOYER_ID));

    expect(res.jobId).toBe(JOB_ID);
    expect(res.headcount).toBe(2);
    expect(res.confirmedCount).toBe(1); // status==='confirmed' 1건
    expect(res.workers).toHaveLength(2);

    const w1 = res.workers.find((w) => w.applicationId === APP_1)!;
    expect(w1.seniorMaskedName).toBe('김O수'); // 실명 비노출
    expect(w1.applicationStatus).toBe('completed');
    expect(w1.proofStatus).toBe('verified');
    expect(w1.verificationScore).toBe(0.876);
    expect(w1.confirmedAt).toBe('2026-06-20T07:00:00.000Z');

    const w2 = res.workers.find((w) => w.applicationId === APP_2)!;
    expect(w2.seniorMaskedName).toBe('이O자');
    expect(w2.proofStatus).toBeNull(); // proof 없음 → null
    expect(w2.verificationScore).toBeNull();
  });

  it('이름 없는 시니어 → OOO 마스킹, confirmedAt null 허용', async () => {
    const prisma = makePrisma({
      job: jobRow,
      apps: [{ id: APP_1, seniorId: SENIOR_1, status: 'no_show', confirmedAt: null }],
      users: [{ id: SENIOR_1, name: null }],
      proofs: [],
    });
    const res = await svc(prisma).forJob(JOB_ID, asActor('employer', EMPLOYER_ID));
    expect(res.workers[0].seniorMaskedName).toBe('OOO');
    expect(res.workers[0].confirmedAt).toBeNull();
    expect(res.workers[0].proofStatus).toBeNull();
  });

  it('agency_admin / system 은 조회 가능', async () => {
    const prisma = makePrisma({ job: jobRow, apps: [] });
    await expect(
      svc(prisma).forJob(JOB_ID, asActor('agency_admin', 'admin')),
    ).resolves.toMatchObject({ jobId: JOB_ID });
    await expect(
      svc(makePrisma({ job: jobRow, apps: [] })).forJob(JOB_ID, asActor('system', 'sys')),
    ).resolves.toMatchObject({ jobId: JOB_ID });
  });
});
