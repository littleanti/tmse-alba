import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/common/prisma/prisma.service';
import { resetDb } from './helpers/db.helper';
import {
  bootstrapAppWithOtpCapture,
  CapturingOtpSender,
  loginViaOtp,
  bearer,
  type AuthedUser,
} from './helpers/auth.helper';

/**
 * 통합 테스트 (A) — PostGIS geography 왕복.
 * 실 코드 경로(POST /v3/jobs)로 Job 을 만들고, site_geog/pickup_geog 를 ST_X/ST_Y 로 읽어
 * 입력 좌표와 일치하는지 검증한다. 단위 테스트(Prisma 모킹)로는 검증 불가능한 영역.
 */
describe('PostGIS geography round-trip (A) — real DB', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let otp: CapturingOtpSender;
  let employer: AuthedUser;

  const SITE = { lat: 36.46123, lng: 127.13456 };
  const PICKUP = { lat: 36.47001, lng: 127.14002 };

  beforeAll(async () => {
    ({ app, prisma, otp } = await bootstrapAppWithOtpCapture());
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(async () => {
    await resetDb(prisma);
    employer = await loginViaOtp(app, otp, '+821022220001', 'employer');
    // 공고 작성 전 EmployerProfile 필요 — 실 DB 에 직접 생성.
    await prisma.employerProfile.create({
      data: { userId: employer.userId, businessName: '영동농협' },
    });
  });

  async function createJob(body: Record<string, unknown>): Promise<string> {
    const res = await request(app.getHttpServer())
      .post('/v3/jobs')
      .set('Authorization', bearer(employer.accessToken))
      .send(body)
      .expect(201);
    return res.body.id as string;
  }

  it('site_geog 가 입력 좌표로 저장되고 ST_X/ST_Y 로 정확히 복원된다', async () => {
    const id = await createJob({
      title: '사과 수확',
      workType: 'harvest',
      wagePerDay: 90000,
      workDate: '2026-07-10',
      startTime: '07:00',
      endTime: '12:00',
      headcount: 3,
      site: { lat: SITE.lat, lng: SITE.lng, address: '충북 영동군' },
    });

    const rows = await prisma.$queryRawUnsafe<
      { lng: number; lat: number; srid: number; not_null: boolean }[]
    >(
      `SELECT ST_X(site_geog::geometry) AS lng, ST_Y(site_geog::geometry) AS lat,
              ST_SRID(site_geog::geometry) AS srid, (site_geog IS NOT NULL) AS not_null
       FROM job WHERE id = $1::uuid`,
      id,
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].not_null).toBe(true);
    expect(rows[0].srid).toBe(4326);
    // geography 왕복 후 부동소수 오차 허용.
    expect(rows[0].lat).toBeCloseTo(SITE.lat, 6);
    expect(rows[0].lng).toBeCloseTo(SITE.lng, 6);
  });

  it('pickupRequired=true 면 pickup_geog 도 좌표로 저장된다(CHECK chk job_pickup_consistent 만족)', async () => {
    const id = await createJob({
      title: '선별 작업',
      workType: 'sorting',
      wagePerDay: 85000,
      workDate: '2026-07-11',
      startTime: '08:00',
      endTime: '13:00',
      headcount: 2,
      site: { lat: SITE.lat, lng: SITE.lng },
      pickupRequired: true,
      pickup: { lat: PICKUP.lat, lng: PICKUP.lng, address: '농협 앞' },
    });

    const rows = await prisma.$queryRawUnsafe<{ lng: number; lat: number }[]>(
      `SELECT ST_X(pickup_geog::geometry) AS lng, ST_Y(pickup_geog::geometry) AS lat
       FROM job WHERE id = $1::uuid`,
      id,
    );
    expect(rows[0].lat).toBeCloseTo(PICKUP.lat, 6);
    expect(rows[0].lng).toBeCloseTo(PICKUP.lng, 6);
  });

  it('pickup 미지정 → pickup_geog 는 NULL, site_geog 는 NOT NULL', async () => {
    const id = await createJob({
      title: '청소',
      workType: 'cleaning',
      wagePerDay: 80000,
      workDate: '2026-07-12',
      startTime: '09:00',
      endTime: '12:00',
      headcount: 1,
      site: { lat: SITE.lat, lng: SITE.lng },
    });

    const rows = await prisma.$queryRawUnsafe<
      { pickup_null: boolean; site_not_null: boolean }[]
    >(
      `SELECT (pickup_geog IS NULL) AS pickup_null, (site_geog IS NOT NULL) AS site_not_null
       FROM job WHERE id = $1::uuid`,
      id,
    );
    expect(rows[0].pickup_null).toBe(true);
    expect(rows[0].site_not_null).toBe(true);
  });
});
