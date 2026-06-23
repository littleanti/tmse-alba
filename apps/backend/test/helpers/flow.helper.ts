import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { PrismaService } from '../../src/common/prisma/prisma.service';
import {
  CapturingOtpSender,
  loginViaOtp,
  bearer,
  type AuthedUser,
} from './auth.helper';

export interface WalkingSkeletonActors {
  employer: AuthedUser;
  senior: AuthedUser;
  /**
   * confirm / payout auto-request 를 호출하는 운영 주체.
   * 'system' 역할은 OTP 외부 발급이 금지(RequestOtpDto)되어 있어, 동일 권한(@Roles('system','agency_admin'))을
   * 가진 agency_admin 으로 실 OTP 흐름을 통해 발급한다.
   */
  operator: AuthedUser;
}

export interface VerifiedWorkContext {
  actors: WalkingSkeletonActors;
  jobId: string;
  applicationId: string;
  completionProofId: string;
}

const SITE = { lat: 36.5, lng: 127.2 };
const HOME = { lat: 36.505, lng: 127.205 }; // 약 700m — 반경 내
const WORK_DATE = '2026-09-01';

/**
 * 워킹 스켈레톤을 실 DB + HTTP 로 관통해 verified WorkCompletionProof 까지 도달시킨다.
 * OTP(mock)→verify→JWT → Job 생성 → auto-search → apply → confirm → mobility-plan + boarding(JWS)
 * → attendance(qr+geo) → completion-confirm → proof.verified.
 * 외부(OTP/Map/STT/PG)는 코드의 Mock/Stub 그대로. payout 은 호출부가 별도 트리거.
 *
 * @param phoneSuffix 테스트별 고유 전화번호 접미(번호 충돌 방지).
 */
export async function driveToVerifiedCompletion(
  app: INestApplication,
  prisma: PrismaService,
  otp: CapturingOtpSender,
  phoneSuffix: string,
): Promise<VerifiedWorkContext> {
  const server = app.getHttpServer();

  // 1) 인증(실 OTP 흐름)
  // 유효한 국내 휴대폰 E.164: +8210 + 8자리(로컬 010+8=11자리). phoneSuffix(2자리)로 충돌 방지.
  const employer = await loginViaOtp(app, otp, `+8210${phoneSuffix}000001`, 'employer');
  const senior = await loginViaOtp(app, otp, `+8210${phoneSuffix}000002`, 'senior');
  const operator = await loginViaOtp(app, otp, `+8210${phoneSuffix}000003`, 'agency_admin');

  await prisma.employerProfile.create({
    data: { userId: employer.userId, businessName: 'e2e농협' },
  });
  await prisma.seniorProfile.create({
    data: {
      userId: senior.userId,
      homeLat: HOME.lat,
      homeLng: HOME.lng,
      avoidWorkTypes: [],
      mobilityPreference: 'pickup_ok',
      payoutAccountRef: 'acct_e2e_senior',
    },
  });

  // 2) Job 생성(employer)
  const jobRes = await request(server)
    .post('/v3/jobs')
    .set('Authorization', bearer(employer.accessToken))
    .send({
      title: 'e2e 청소',
      workType: 'cleaning',
      wagePerDay: 90000,
      workDate: WORK_DATE,
      startTime: '09:00',
      endTime: '13:00',
      headcount: 1,
      site: { lat: SITE.lat, lng: SITE.lng, address: '작업지' },
    })
    .expect(201);
  const jobId: string = jobRes.body.id;

  // 3) auto-search(senior) — 실 매칭으로 추천 생성
  const searchRes = await request(server)
    .post('/v3/match/auto-search')
    .set('Authorization', bearer(senior.accessToken))
    .send({
      criteria: { work_date: WORK_DATE, max_distance_m: 10_000, work_types: ['cleaning'] },
      limit: 3,
    })
    .expect(200);
  const reco = (searchRes.body.recommendations as { recommendation_id: string; job: { job_id: string } }[]).find(
    (r) => r.job.job_id === jobId,
  );
  if (!reco) throw new Error('auto-search did not return the created job');

  // 4) apply(senior) → 201
  const applyRes = await request(server)
    .post(`/v3/jobs/${jobId}/apply`)
    .set('Authorization', bearer(senior.accessToken))
    .send({ recommendation_id: reco.recommendation_id })
    .expect(201);
  const applicationId: string = applyRes.body.application_id;

  // 5) confirm(system) → headcount(1) 충족 → job filled
  await request(server)
    .post(`/v3/applications/${applicationId}/confirm`)
    .set('Authorization', bearer(operator.accessToken))
    .send({})
    .expect(200);

  // 6) mobility-plan 조회(senior) → boarding JWS 토큰. confirm 이벤트 구독으로 plan 생성됨.
  const planRes = await request(server)
    .get(`/v3/applications/${applicationId}/mobility-plan`)
    .set('Authorization', bearer(senior.accessToken))
    .expect(200);
  const boardingToken: string = planRes.body.boardingToken;

  // 7) boarding 기록(senior, qr + JWS 토큰) → planned→boarding
  await request(server)
    .post('/v3/boarding-events')
    .set('Authorization', bearer(senior.accessToken))
    .send({ boardingToken, method: 'qr', geo: { lat: SITE.lat, lng: SITE.lng } })
    .expect(201);

  // 8) attendance check_in(senior, qr + geo 작업지) → qrNfc 0.95 + geofence 신호
  await request(server)
    .post('/v3/attendance-events')
    .set('Authorization', bearer(senior.accessToken))
    .send({
      applicationId,
      type: 'check_in',
      method: 'qr',
      geo: { lat: SITE.lat, lng: SITE.lng },
    })
    .expect(201);

  // 9) completion-confirm(employer) → employer_confirm 신호 → 검증 점수 ≥ 0.75 → verified
  const confirmRes = await request(server)
    .post(`/v3/applications/${applicationId}/completion-confirm`)
    .set('Authorization', bearer(employer.accessToken))
    .send({ confirmed: true })
    .expect(200);
  if (confirmRes.body.proof.status !== 'verified') {
    throw new Error(
      `completion proof not verified (status=${confirmRes.body.proof.status}, score=${confirmRes.body.proof.verificationScore})`,
    );
  }

  // proof id 는 HTTP 응답에 없으므로 실 DB 에서 조회(테스트 검사 목적).
  const proof = await prisma.workCompletionProof.findUnique({ where: { applicationId } });
  if (!proof) throw new Error('completion proof row not found in DB');

  return {
    actors: { employer, senior, operator },
    jobId,
    applicationId,
    completionProofId: proof.id,
  };
}
