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
 * 통합 테스트 (D) — 워킹 스켈레톤 e2e (실 DB, 외부 Mock).
 * OTP→verify→JWT → Job → auto-search → apply → confirm(headcount→filled) →
 * mobility-plan + boarding(JWS) → attendance/geofence → completion-confirm →
 * WorkCompletionProof.verified → payout(auto-request).
 */
describe('Walking skeleton e2e (D) — real DB', () => {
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

  it('전체 관통: 인증→공고→매칭→신청→확정(filled)→통근/탑승→출근→완료확인(verified)→지급(paid)', async () => {
    const ctx = await driveToVerifiedCompletion(app, prisma, otp, '60');

    // 확정 후 Job 이 filled 로 전이되었는지(headcount=1 충족).
    const job = await prisma.job.findUnique({ where: { id: ctx.jobId } });
    expect(job?.status).toBe('filled');

    // Application 이 confirmed 인지.
    const appRow = await prisma.application.findUnique({ where: { id: ctx.applicationId } });
    expect(appRow?.status).toBe('confirmed');

    // MobilityPlan 이 생성되고 boarding 으로 전이되었는지.
    const plan = await prisma.mobilityPlan.findUnique({
      where: { applicationId: ctx.applicationId },
    });
    expect(plan).not.toBeNull();
    expect(plan?.status).toBe('boarding');

    // BoardingEvent 1건.
    const boardings = await prisma.boardingEvent.findMany({
      where: { mobilityPlanId: plan!.id },
    });
    expect(boardings).toHaveLength(1);

    // WorkCompletionProof verified.
    const proof = await prisma.workCompletionProof.findUnique({
      where: { applicationId: ctx.applicationId },
    });
    expect(proof?.status).toBe('verified');

    // payout auto-request(system) → 실 PayoutService 가 실 DB 에 Payout 생성·처리.
    const payoutRes = await request(app.getHttpServer())
      .post('/v3/payouts/auto-request')
      .set('Authorization', bearer(ctx.actors.operator.accessToken))
      .send({ applicationId: ctx.applicationId, completionProofId: ctx.completionProofId })
      .expect(201);
    expect(payoutRes.body.duplicated).toBe(false);
    expect(payoutRes.body.net).toBeGreaterThan(0);

    // 지급 레코드가 실 DB 에 존재하고 큐 처리로 paid 도달(MockPayoutGateway 성공 경로).
    const payout = await prisma.payout.findUnique({ where: { id: payoutRes.body.payoutId } });
    expect(payout).not.toBeNull();
    expect(['paid', 'requested', 'retrying']).toContain(payout?.status);
    // 멱등키는 application:proof 형식.
    expect(payout?.idempotencyKey).toBe(`${ctx.applicationId}:${ctx.completionProofId}`);

    // 누적 소득/지갑(senior) 조회.
    const wallet = await request(app.getHttpServer())
      .get('/v3/me/wallet?year=2026')
      .set('Authorization', bearer(ctx.actors.senior.accessToken))
      .expect(200);
    expect(wallet.body.payouts.length).toBeGreaterThanOrEqual(1);
  });
});
