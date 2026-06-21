import { TrustService } from './trust.service';
import { TrustScoreRepository } from '../trust-score.repository';
import type { AuditService } from '../../audit/audit.service';

/**
 * TrustService 단위 테스트 (03_IMPL §M7.8 T2·T13).
 * 메모리 폴백 리포(DB 없음) + 감사 스파이로 이벤트 증분 갱신·AuditEvent 기록을 검증한다.
 */
function makeService(): {
  trust: TrustService;
  auditSpy: jest.Mock;
} {
  const prismaStub = {
    trustScore: {
      findUnique: async () => {
        throw new Error('no DB');
      },
      upsert: async () => {
        throw new Error('no DB');
      },
    },
  } as any;
  const repo = new TrustScoreRepository(prismaStub);
  const auditSpy = jest.fn().mockResolvedValue(undefined);
  const audit = { record: auditSpy } as unknown as AuditService;
  return { trust: new TrustService(repo, audit), auditSpy };
}

describe('TrustService (이벤트 증분 갱신)', () => {
  it('T14: 미존재 사용자 getScoreValue=0.5, isRestricted=false', async () => {
    const { trust } = makeService();
    expect(await trust.getScoreValue('u-x')).toBe(0.5);
    expect(await trust.isRestricted('u-x')).toBe(false);
    expect(await trust.getScore('u-x')).toBeNull();
  });

  it('work.completed → 완료 +1, score 상승, AuditEvent 기록', async () => {
    const { trust, auditSpy } = makeService();
    const r1 = await trust.onWorkCompleted('u-1', 0.95);
    expect(r1.completedJobs).toBe(1);
    expect(r1.attendanceConfidenceAvg).toBeCloseTo(0.95, 3);
    expect(auditSpy).toHaveBeenCalledWith(
      'trust.updated',
      'TrustScore',
      'u-1',
      expect.objectContaining({ reason: 'work.completed' }),
      'u-1',
    );
    const r2 = await trust.onWorkCompleted('u-1', 0.95);
    expect(r2.completedJobs).toBe(2);
    expect(r2.score).toBeGreaterThan(r1.score);
  });

  it('T2: no_show → score 하향', async () => {
    const { trust } = makeService();
    await trust.onWorkCompleted('u-2', 0.9); // 이력 축적
    const before = (await trust.getScore('u-2'))!.score;
    const after = await trust.onNoShow('u-2');
    expect(after.noShowCount).toBe(1);
    expect(after.score).toBeLessThan(before);
  });

  it('반복 노쇼(3회) → restriction_until 설정 → isRestricted=true', async () => {
    const { trust } = makeService();
    await trust.onNoShow('u-3');
    await trust.onNoShow('u-3');
    const r = await trust.onNoShow('u-3');
    expect(r.noShowCount).toBe(3);
    expect(r.restrictionUntil).not.toBeNull();
    expect(await trust.isRestricted('u-3')).toBe(true);
  });

  it('application.cancelled: 24h 이내면 late_cancellation 증가', async () => {
    const { trust } = makeService();
    const late = await trust.onCancelled('u-4', 5);
    expect(late.cancellationCount).toBe(1);
    expect(late.lateCancellationCount).toBe(1);
    const early = await trust.onCancelled('u-4', 48);
    expect(early.cancellationCount).toBe(2);
    expect(early.lateCancellationCount).toBe(1);
  });

  it('review.submitted: 상호평가 이동평균 누적', async () => {
    const { trust } = makeService();
    const r1 = await trust.onReview('u-5', 4);
    expect(r1.peerRatingAvg).toBe(4);
    expect(r1.peerRatingCount).toBe(1);
    const r2 = await trust.onReview('u-5', 2);
    expect(r2.peerRatingAvg).toBe(3);
    expect(r2.peerRatingCount).toBe(2);
  });

  it('mobility.boarding.result: 실패는 통근 성공률을 낮춘다', async () => {
    const { trust } = makeService();
    await trust.onBoarding('u-6', true);
    const ok = (await trust.getScore('u-6'))!.mobilitySuccessAvg;
    await trust.onBoarding('u-6', false);
    const fail = (await trust.getScore('u-6'))!.mobilitySuccessAvg;
    expect(fail).toBeLessThan(ok);
  });
});
