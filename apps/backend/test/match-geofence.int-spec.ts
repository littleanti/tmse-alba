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
 * 통합 테스트 (B) — ST_DWithin 지오펜스 + 거리 정렬.
 * 실 geography 로 저장된 공고들에 대해, 실 매칭 서비스(POST /v3/match/auto-search)가
 * 반경 내 후보만 실제 거리 오름차순으로 반환하고 반경 밖은 제외하는지 검증한다.
 * 추가로 실 DB 의 ST_DWithin(site_geog, home, radius) 결과와 일치함을 확인한다.
 */
describe('Match geofence / ST_DWithin (B) — real DB', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let otp: CapturingOtpSender;
  let employer: AuthedUser;
  let senior: AuthedUser;

  const HOME = { lat: 36.5, lng: 127.2 };
  const WORK_DATE = '2026-08-05';

  // 같은 위도에서 동쪽으로 distM 미터 떨어진 좌표.
  function east(distM: number): { lat: number; lng: number } {
    const metersPerDegLng = 111_320 * Math.cos((HOME.lat * Math.PI) / 180);
    return { lat: HOME.lat, lng: HOME.lng + distM / metersPerDegLng };
  }

  const NEAR = east(1_000); // ~1km
  const MID = east(4_000); // ~4km
  const FAR = east(40_000); // ~40km (반경 밖)

  beforeAll(async () => {
    ({ app, prisma, otp } = await bootstrapAppWithOtpCapture());
  });

  afterAll(async () => {
    await app.close();
  });

  let nearId: string;
  let midId: string;
  let farId: string;

  beforeEach(async () => {
    await resetDb(prisma);
    employer = await loginViaOtp(app, otp, '+821033330001', 'employer');
    await prisma.employerProfile.create({
      data: { userId: employer.userId, businessName: '매칭테스트' },
    });
    senior = await loginViaOtp(app, otp, '+821033330002', 'senior');
    await prisma.seniorProfile.create({
      data: {
        userId: senior.userId,
        homeLat: HOME.lat,
        homeLng: HOME.lng,
        avoidWorkTypes: [],
        mobilityPreference: 'pickup_ok',
      },
    });

    nearId = await createJob('가까운 청소', NEAR);
    midId = await createJob('중간 청소', MID);
    farId = await createJob('먼 청소', FAR);
  });

  async function createJob(title: string, site: { lat: number; lng: number }): Promise<string> {
    const res = await request(app.getHttpServer())
      .post('/v3/jobs')
      .set('Authorization', bearer(employer.accessToken))
      .send({
        title,
        workType: 'cleaning',
        wagePerDay: 80000,
        workDate: WORK_DATE,
        startTime: '09:00',
        endTime: '13:00',
        headcount: 3,
        site,
      })
      .expect(201);
    return res.body.id as string;
  }

  it('auto-search: 반경(10km) 내 후보만 거리 오름차순 반환, 반경 밖 제외', async () => {
    const res = await request(app.getHttpServer())
      .post('/v3/match/auto-search')
      .set('Authorization', bearer(senior.accessToken))
      .send({
        criteria: { work_date: WORK_DATE, max_distance_m: 10_000, work_types: ['cleaning'] },
        limit: 3,
      })
      .expect(200);

    const recs = res.body.recommendations as { job: { job_id: string; distance_m: number } }[];
    const ids = recs.map((r) => r.job.job_id);
    // 반경 내 2건만, 가까운 순.
    expect(ids).toEqual([nearId, midId]);
    expect(ids).not.toContain(farId);
  });

  it('실 DB ST_DWithin(site_geog, home, 10km) 도 동일한 후보 집합을 반환한다', async () => {
    const rows = await prisma.$queryRawUnsafe<{ id: string; dist: number }[]>(
      `SELECT id, ST_Distance(site_geog, ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography) AS dist
       FROM job
       WHERE ST_DWithin(site_geog, ST_SetSRID(ST_MakePoint($1, $2), 4326)::geography, 10000)
       ORDER BY dist ASC`,
      HOME.lng,
      HOME.lat,
    );
    const ids = rows.map((r) => r.id);
    expect(ids).toEqual([nearId, midId]);
    expect(ids).not.toContain(farId);
    // 거리 근사 검증(±5%): near≈1km, mid≈4km.
    expect(Number(rows[0].dist)).toBeGreaterThan(900);
    expect(Number(rows[0].dist)).toBeLessThan(1_100);
    expect(Number(rows[1].dist)).toBeGreaterThan(3_800);
    expect(Number(rows[1].dist)).toBeLessThan(4_200);
  });

  it('반경을 2km 로 좁히면 가장 가까운 1건만 반환', async () => {
    const res = await request(app.getHttpServer())
      .post('/v3/match/auto-search')
      .set('Authorization', bearer(senior.accessToken))
      .send({
        criteria: { work_date: WORK_DATE, max_distance_m: 2_000, work_types: ['cleaning'] },
        limit: 3,
      })
      .expect(200);
    const ids = (res.body.recommendations as { job: { job_id: string; distance_m: number } }[]).map((r) => r.job.job_id);
    expect(ids).toEqual([nearId]);
  });
});
