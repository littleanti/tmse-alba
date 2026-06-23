import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/common/prisma/prisma.service';
import { resetDb } from './helpers/db.helper';
import {
  bootstrapAppWithOtpCapture,
  CapturingOtpSender,
  loginViaOtp,
  bearer,
} from './helpers/auth.helper';

/**
 * 통합 테스트 (E) — 실 앱 HTTP 레벨 RBAC + 실 OTP 인증 흐름.
 * 외부 OTP 만 캡처용으로 교체하고 DB/Redis 는 실제 사용한다.
 */
describe('Auth + RBAC (E) — real DB, HTTP', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let otp: CapturingOtpSender;

  beforeAll(async () => {
    ({ app, prisma, otp } = await bootstrapAppWithOtpCapture());
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(async () => {
    await resetDb(prisma);
  });

  it('실 OTP 흐름으로 JWT 발급(POST /v3/auth/otp → verify) → 신규 사용자 생성', async () => {
    const user = await loginViaOtp(app, otp, '+821012345678', 'senior');
    expect(user.accessToken).toBeTruthy();
    expect(user.refreshToken).toBeTruthy();
    expect(user.role).toBe('senior');

    // 실 DB 에 사용자가 생성되었는지 확인.
    const row = await prisma.user.findUnique({ where: { id: user.userId } });
    expect(row).not.toBeNull();
    expect(row?.phone).toBe('+821012345678');
    expect(row?.role).toBe('senior');
  });

  it('토큰 없음 → 401 (보호 라우트 GET /v3/me)', async () => {
    await request(app.getHttpServer()).get('/v3/me').expect(401);
  });

  it('잘못된 역할 → 403 (senior 가 employer 전용 POST /v3/jobs)', async () => {
    const senior = await loginViaOtp(app, otp, '+821012345001', 'senior');
    await request(app.getHttpServer())
      .post('/v3/jobs')
      .set('Authorization', bearer(senior.accessToken))
      .send({
        title: 't',
        workType: 'cleaning',
        wagePerDay: 80000,
        workDate: '2026-07-01',
        startTime: '09:00',
        endTime: '12:00',
        headcount: 2,
        site: { lat: 37.5, lng: 127.0 },
      })
      .expect(403);
  });

  it('올바른 역할 + 토큰 → 200 (senior 가 GET /v3/me)', async () => {
    const senior = await loginViaOtp(app, otp, '+821012345002', 'senior');
    const res = await request(app.getHttpServer())
      .get('/v3/me')
      .set('Authorization', bearer(senior.accessToken))
      .expect(200);
    expect(res.body.id).toBe(senior.userId);
  });
});
