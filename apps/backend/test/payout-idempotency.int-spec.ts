import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../src/common/prisma/prisma.service';
import { resetDb } from './helpers/db.helper';
import {
  bootstrapAppWithOtpCapture,
  CapturingOtpSender,
  bearer,
} from './helpers/auth.helper';
import { driveToVerifiedCompletion } from './helpers/flow.helper';

/**
 * 통합 테스트 (C) — payout idempotency UNIQUE 제약(uq_payout_idem) 실 DB 검증.
 * 동일 idempotency_key(application:proof)로 auto-request 를 두 번 호출해도 두 번째는
 * 신규 row 를 만들지 않고(실 UNIQUE 제약 처리) 기존 Payout 을 반환하는지 확인한다.
 */
describe('Payout idempotency (C) — real DB UNIQUE', () => {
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

  it('동일 idempotency_key 로 2회 auto-request → 두 번째는 신규 생성 없이 기존 Payout 반환', async () => {
    const ctx = await driveToVerifiedCompletion(app, prisma, otp, '70');
    const body = {
      applicationId: ctx.applicationId,
      completionProofId: ctx.completionProofId,
    };

    // 1차: 신규 생성(201).
    const first = await request(app.getHttpServer())
      .post('/v3/payouts/auto-request')
      .set('Authorization', bearer(ctx.actors.operator.accessToken))
      .send(body)
      .expect(201);
    expect(first.body.duplicated).toBe(false);

    const countAfterFirst = await prisma.payout.count({
      where: { applicationId: ctx.applicationId },
    });
    expect(countAfterFirst).toBe(1);

    // 2차: 동일 키 → 멱등 히트(200), 신규 생성 없음.
    const second = await request(app.getHttpServer())
      .post('/v3/payouts/auto-request')
      .set('Authorization', bearer(ctx.actors.operator.accessToken))
      .send(body)
      .expect(200);
    expect(second.body.duplicated).toBe(true);
    expect(second.body.payoutId).toBe(first.body.payoutId);

    // 실 DB 행 수는 여전히 1(두 번째가 새 row 를 만들지 않음).
    const countAfterSecond = await prisma.payout.count({
      where: { applicationId: ctx.applicationId },
    });
    expect(countAfterSecond).toBe(1);

    // 실 UNIQUE 제약(uq_payout_idem)이 동일 키 두 번째 INSERT 를 막는지 직접 검증.
    const dupKey = `${ctx.applicationId}:${ctx.completionProofId}`;
    await expect(
      prisma.payout.create({
        data: {
          applicationId: ctx.applicationId,
          seniorId: ctx.actors.senior.userId,
          employerId: ctx.actors.employer.userId,
          gross: 90000,
          tax: 0,
          supportAmount: 54000,
          employerAmount: 36000,
          net: 90000,
          idempotencyKey: dupKey,
          status: 'pending',
        },
      }),
    ).rejects.toMatchObject({ code: 'P2002' });
  });
});
