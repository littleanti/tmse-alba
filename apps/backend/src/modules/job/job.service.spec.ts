import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { JobService } from './job.service';
import { StubMapProvider } from './providers/stub-map.provider';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import type { CreateJobDto } from './dto/create-job.dto';

const EMPLOYER_ID = '11111111-1111-1111-1111-111111111111';
const OTHER_EMPLOYER_ID = '22222222-2222-2222-2222-222222222222';
const JOB_ID = '33333333-3333-3333-3333-333333333333';
const AGENCY_ID = '44444444-4444-4444-4444-444444444444';
const PROGRAM_ID = '55555555-5555-5555-5555-555555555555';
const AGENCY_ADMIN_ID = '66666666-6666-6666-6666-666666666666';

const auditMock = { record: jest.fn(async () => undefined) };

function asActor(role: AuthUser['role'], id: string): AuthUser {
  return { id, role };
}

function baseDto(over: Partial<CreateJobDto> = {}): CreateJobDto {
  return {
    title: '사과 수확',
    workType: 'harvest',
    wagePerDay: 90000,
    workDate: '2026-06-20',
    startTime: '07:00',
    endTime: '12:00',
    headcount: 3,
    site: { lat: 36.1234, lng: 127.5678, address: '충북 영동군' },
    ...over,
  } as CreateJobDto;
}

/** Prisma 모킹: 단순 in-memory job 저장 + employer/program/user 룩업. */
function makePrisma(opts: {
  employerExists?: boolean;
  job?: Record<string, unknown> | null;
  program?: Record<string, unknown> | null;
  adminAgencyId?: string | null;
} = {}) {
  const created: Record<string, unknown>[] = [];
  let jobRow = opts.job ?? null;
  return {
    _created: created,
    employerProfile: {
      findUnique: jest.fn(async () =>
        opts.employerExists === false ? null : { userId: EMPLOYER_ID, businessName: 'X' },
      ),
    },
    b2GProgram: {
      findUnique: jest.fn(async () => opts.program ?? null),
    },
    user: {
      findUnique: jest.fn(async () => ({ id: AGENCY_ADMIN_ID, agencyId: opts.adminAgencyId ?? null })),
    },
    job: {
      findUnique: jest.fn(async () => jobRow),
      update: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
        jobRow = { ...(jobRow as object), ...data, updatedAt: new Date('2026-06-17T10:00:00Z') };
        return jobRow;
      }),
    },
  };
}

/**
 * JobRepository 모킹: createWithGeog 의 site/pickup 객체 입력을 영속 row 형태(siteLat/siteLng,
 * pickupLat/pickupLng)로 평탄화해 돌려준다. 실제 raw INSERT 가 RETURNING 으로 주는 형태를 모사.
 */
function makeJobRepo(created: Record<string, unknown>[]) {
  return {
    createWithGeog: jest.fn(async (input: Record<string, unknown>) => {
      const site = input.site as { lat: number; lng: number };
      const pickup = input.pickup as { lat: number; lng: number } | null;
      const { site: _s, pickup: _p, ...rest } = input;
      const row = {
        id: JOB_ID,
        createdAt: new Date('2026-06-17T00:00:00Z'),
        updatedAt: new Date('2026-06-17T00:00:00Z'),
        ...rest,
        siteLat: site.lat,
        siteLng: site.lng,
        pickupLat: pickup?.lat ?? null,
        pickupLng: pickup?.lng ?? null,
      };
      created.push(row);
      return row;
    }),
  };
}

function svc(prisma: ReturnType<typeof makePrisma>) {
  return new JobService(
    prisma as never,
    auditMock as never,
    makeJobRepo(prisma._created) as never,
    new StubMapProvider(),
  );
}

describe('JobService', () => {
  beforeEach(() => auditMock.record.mockClear());

  describe('create', () => {
    it('정상 생성 → status=open, audit job.created (T6 보조: 좌표 보존)', async () => {
      const prisma = makePrisma();
      const res = await svc(prisma).create(EMPLOYER_ID, baseDto());
      expect(res.status).toBe('open');
      expect(res.employerId).toBe(EMPLOYER_ID);
      expect(res.site).toEqual({ lat: 36.1234, lng: 127.5678, address: '충북 영동군' });
      expect(auditMock.record).toHaveBeenCalledWith(
        'job.created',
        'Job',
        JOB_ID,
        expect.any(Object),
        EMPLOYER_ID,
      );
    });

    it('endTime <= startTime → 400 (T2)', async () => {
      const prisma = makePrisma();
      await expect(
        svc(prisma).create(EMPLOYER_ID, baseDto({ startTime: '12:00', endTime: '07:00' })),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('employer 프로필 없음 → 403', async () => {
      const prisma = makePrisma({ employerExists: false });
      await expect(svc(prisma).create(EMPLOYER_ID, baseDto())).rejects.toBeInstanceOf(
        ForbiddenException,
      );
    });

    it('pickupRequired=true & pickup 누락 → 400 (T4)', async () => {
      const prisma = makePrisma();
      await expect(
        svc(prisma).create(EMPLOYER_ID, baseDto({ pickupRequired: true })),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('국내 범위 밖 좌표 → 422 (T5)', async () => {
      const prisma = makePrisma();
      await expect(
        svc(prisma).create(EMPLOYER_ID, baseDto({ site: { lat: 48.85, lng: 2.35 } })),
      ).rejects.toBeInstanceOf(UnprocessableEntityException);
    });

    it('pickup 좌표가 국내 밖 → 422 (T5)', async () => {
      const prisma = makePrisma();
      await expect(
        svc(prisma).create(
          EMPLOYER_ID,
          baseDto({ pickupRequired: true, pickup: { lat: 0, lng: 0 } }),
        ),
      ).rejects.toBeInstanceOf(UnprocessableEntityException);
    });

    it('존재하지 않는 programId → 400', async () => {
      const prisma = makePrisma({ program: null });
      await expect(
        svc(prisma).create(EMPLOYER_ID, baseDto({ programId: PROGRAM_ID })),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('programId 기간 밖 workDate → 400 (T11)', async () => {
      const prisma = makePrisma({
        program: {
          id: PROGRAM_ID,
          agencyId: AGENCY_ID,
          periodStart: new Date('2026-07-01'),
          periodEnd: new Date('2026-07-31'),
        },
      });
      await expect(
        svc(prisma).create(EMPLOYER_ID, baseDto({ programId: PROGRAM_ID, workDate: '2026-06-20' })),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('programId 기간 내 workDate → 정상', async () => {
      const prisma = makePrisma({
        program: {
          id: PROGRAM_ID,
          agencyId: AGENCY_ID,
          periodStart: new Date('2026-06-01'),
          periodEnd: new Date('2026-06-30'),
        },
      });
      const res = await svc(prisma).create(
        EMPLOYER_ID,
        baseDto({ programId: PROGRAM_ID, workDate: '2026-06-20' }),
      );
      expect(res.programId).toBe(PROGRAM_ID);
    });
  });

  describe('findById (가시성)', () => {
    const row = {
      id: JOB_ID,
      employerId: EMPLOYER_ID,
      programId: null,
      title: 't',
      workType: 'harvest',
      intensity: 'medium',
      posture: 'mixed',
      loadWeight: 'light',
      accessibilityTags: [],
      wagePerDay: 90000,
      workDate: new Date('2026-06-20'),
      startTime: '07:00',
      endTime: '12:00',
      headcount: 3,
      siteLat: 36.1,
      siteLng: 127.5,
      siteAddress: null,
      pickupRequired: false,
      pickupLat: null,
      pickupLng: null,
      pickupAddress: null,
      recurrenceRule: null,
      sourceJobId: null,
      status: 'open',
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    it('소유 employer 는 조회 가능', async () => {
      const prisma = makePrisma({ job: row });
      const res = await svc(prisma).findById(JOB_ID, asActor('employer', EMPLOYER_ID));
      expect(res.id).toBe(JOB_ID);
      expect(res.recommendationCount).toBe(0); // M4 디그레이드
    });

    it('타 employer → 403 (T7)', async () => {
      const prisma = makePrisma({ job: row });
      await expect(
        svc(prisma).findById(JOB_ID, asActor('employer', OTHER_EMPLOYER_ID)),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('senior → 403 (T8)', async () => {
      const prisma = makePrisma({ job: row });
      await expect(
        svc(prisma).findById(JOB_ID, asActor('senior', 'sn_1')),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('system 은 조회 가능', async () => {
      const prisma = makePrisma({ job: row });
      const res = await svc(prisma).findById(JOB_ID, asActor('system', 'sys'));
      expect(res.id).toBe(JOB_ID);
    });

    it('없는 공고 → 404', async () => {
      const prisma = makePrisma({ job: null });
      await expect(
        svc(prisma).findById(JOB_ID, asActor('system', 'sys')),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('agency_admin: 같은 agency program 공고 조회 가능', async () => {
      const prisma = makePrisma({
        job: { ...row, programId: PROGRAM_ID },
        program: { id: PROGRAM_ID, agencyId: AGENCY_ID },
        adminAgencyId: AGENCY_ID,
      });
      const res = await svc(prisma).findById(JOB_ID, asActor('agency_admin', AGENCY_ADMIN_ID));
      expect(res.id).toBe(JOB_ID);
    });

    it('agency_admin: 다른 agency program → 403', async () => {
      const prisma = makePrisma({
        job: { ...row, programId: PROGRAM_ID },
        program: { id: PROGRAM_ID, agencyId: AGENCY_ID },
        adminAgencyId: 'other-agency',
      });
      await expect(
        svc(prisma).findById(JOB_ID, asActor('agency_admin', AGENCY_ADMIN_ID)),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('agency_admin: program 미연결 공고 → 403', async () => {
      const prisma = makePrisma({ job: row, adminAgencyId: AGENCY_ID });
      await expect(
        svc(prisma).findById(JOB_ID, asActor('agency_admin', AGENCY_ADMIN_ID)),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });
  });

  describe('close / transition', () => {
    const openRow = {
      id: JOB_ID,
      employerId: EMPLOYER_ID,
      status: 'open',
      updatedAt: new Date('2026-06-17T00:00:00Z'),
    };

    it('open 공고 close → cancelled + audit', async () => {
      const prisma = makePrisma({ job: { ...openRow } });
      const res = await svc(prisma).close(JOB_ID, asActor('employer', EMPLOYER_ID));
      expect(res.status).toBe('cancelled');
      expect(res.closedAt).toBeTruthy();
      expect(prisma.job.update).toHaveBeenCalled();
      expect(auditMock.record).toHaveBeenCalledWith(
        'job.cancelled',
        'Job',
        JOB_ID,
        expect.objectContaining({ by: 'employer' }),
      );
    });

    it('타 employer close → 403 (T7)', async () => {
      const prisma = makePrisma({ job: { ...openRow } });
      await expect(
        svc(prisma).close(JOB_ID, asActor('employer', OTHER_EMPLOYER_ID)),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('이미 cancelled 공고 close → 멱등(200, update 없음) (T9)', async () => {
      const prisma = makePrisma({ job: { ...openRow, status: 'cancelled' } });
      const res = await svc(prisma).close(JOB_ID, asActor('employer', EMPLOYER_ID));
      expect(res.status).toBe('cancelled');
      expect(prisma.job.update).not.toHaveBeenCalled();
      expect(auditMock.record).not.toHaveBeenCalled();
    });

    it('이미 done 공고 close → 멱등(done 유지) (T9)', async () => {
      const prisma = makePrisma({ job: { ...openRow, status: 'done' } });
      const res = await svc(prisma).close(JOB_ID, asActor('system', 'sys'));
      expect(res.status).toBe('done');
      expect(prisma.job.update).not.toHaveBeenCalled();
    });

    it('transition: 합법(open→matching)', async () => {
      const prisma = makePrisma({ job: { ...openRow } });
      await expect(svc(prisma).transition(JOB_ID, 'matching', 'match')).resolves.toBeUndefined();
      expect(prisma.job.update).toHaveBeenCalled();
    });

    it('transition: 불법(done→matching) → 409 (T10)', async () => {
      const prisma = makePrisma({ job: { ...openRow, status: 'done' } });
      await expect(svc(prisma).transition(JOB_ID, 'matching', 'match')).rejects.toBeInstanceOf(
        ConflictException,
      );
    });

    it('close: 없는 공고 → 404', async () => {
      const prisma = makePrisma({ job: null });
      await expect(
        svc(prisma).close(JOB_ID, asActor('employer', EMPLOYER_ID)),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('cloneFrom (반복 공고 S, T13)', () => {
    it('좌표/태그 승계 + source_job_id 설정 + status=open', async () => {
      const src = {
        id: JOB_ID,
        employerId: EMPLOYER_ID,
        programId: null,
        title: '사과 수확',
        workType: 'harvest',
        intensity: 'high',
        posture: 'standing',
        loadWeight: 'medium',
        accessibilityTags: ['shade_provided', 'restroom_near'],
        wagePerDay: 90000,
        workDate: new Date('2026-06-20'),
        startTime: '07:00',
        endTime: '12:00',
        headcount: 3,
        siteLat: 36.1234,
        siteLng: 127.5678,
        siteAddress: '충북',
        pickupRequired: true,
        pickupLat: 36.13,
        pickupLng: 127.57,
        pickupAddress: '농협 앞',
        recurrenceRule: { freq: 'weekly' },
        sourceJobId: null,
        status: 'cancelled',
        createdAt: new Date(),
        updatedAt: new Date(),
      };
      const prisma = makePrisma({ job: src });
      const res = await svc(prisma).cloneFrom(JOB_ID, '2026-06-27');
      expect(res.status).toBe('open');
      expect(res.workDate).toBe('2026-06-27');
      expect(res.sourceJobId).toBe(JOB_ID);
      expect(res.site).toEqual({ lat: 36.1234, lng: 127.5678, address: '충북' });
      expect(res.pickup).toEqual({ lat: 36.13, lng: 127.57, address: '농협 앞' });
      expect(res.accessibilityTags).toEqual(['shade_provided', 'restroom_near']);
    });

    it('없는 원본 → 404', async () => {
      const prisma = makePrisma({ job: null });
      await expect(svc(prisma).cloneFrom(JOB_ID, '2026-06-27')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });
});
