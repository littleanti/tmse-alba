import {
  cancellationScore,
  clamp01,
  completionScore,
  computeTrustScore,
  ewma,
  gradeOf,
  movingAvg,
  peerScore,
  round3,
  TRUST_WEIGHTS,
  type TrustScoreInput,
} from './trust-scoring';

/**
 * 신뢰 점수 산출식 단위 테스트 (03_IMPL §M7.8 T1~T3).
 * 5요소 가중합 경계값·노쇼 영향·출근률 가중차이를 DB 없이 검증한다.
 */

const NEUTRAL: TrustScoreInput = {
  completedJobs: 0,
  attendanceConfidenceAvg: 0,
  cancellationCount: 0,
  lateCancellationCount: 0,
  noShowCount: 0,
  mobilitySuccessAvg: 0,
  peerRatingAvg: null,
  peerRatingCount: 0,
};

describe('trust-scoring (순수 함수)', () => {
  it('가중치 합 = 1.00', () => {
    const sum = Object.values(TRUST_WEIGHTS).reduce((a, b) => a + b, 0);
    expect(round3(sum)).toBe(1);
  });

  it('T1: 완료 0·관측 0(엄격 입력) → 미관측 항이 0이라 0.21(이력 누적 전 하한)', () => {
    const s = computeTrustScore(NEUTRAL);
    // cancel=1.0(감점 없음)*0.15 + peer=0.6*0.10 = 0.15 + 0.06 = 0.21
    // 신규 사용자의 표시 score 는 TrustScore 행 기본값 0.5(미관측을 중립으로 본 값)이며,
    // 출근/통근 관측이 0(미관측)인 순수 입력에서는 0.21 이 수학적 하한이다.
    expect(s).toBeCloseTo(0.21, 3);
  });

  it('신규(평균을 중립 0.5로 가정) 시 0.5 부근', () => {
    // 출근률/통근률 미관측을 0.5 중립으로 본 시나리오(표시용 해석).
    const s = computeTrustScore({
      ...NEUTRAL,
      attendanceConfidenceAvg: 0.5,
      mobilitySuccessAvg: 0.5,
    });
    // 0.25*0.5 + 0.20*0.5 + 0.15*1 + 0.10*0.6 = 0.125+0.1+0.15+0.06 = 0.435
    expect(s).toBeCloseTo(0.435, 3);
  });

  it('T2: 노쇼 1회 → 취소패턴 점수 하락 → score 하향', () => {
    const base: TrustScoreInput = {
      ...NEUTRAL,
      completedJobs: 10,
      attendanceConfidenceAvg: 0.9,
      mobilitySuccessAvg: 0.9,
    };
    const before = computeTrustScore(base);
    const after = computeTrustScore({ ...base, noShowCount: 1 });
    expect(after).toBeLessThan(before);
    // 노쇼 감점 0.40 * cancel 가중 0.15 = 0.06 하락 기대
    expect(round3(before - after)).toBeCloseTo(0.06, 2);
  });

  it('T3: 출근률 0.0 vs 1.0 → 0.25 가중 차이만큼 score 변동', () => {
    const lo = computeTrustScore({ ...NEUTRAL, attendanceConfidenceAvg: 0 });
    const hi = computeTrustScore({ ...NEUTRAL, attendanceConfidenceAvg: 1 });
    expect(round3(hi - lo)).toBeCloseTo(0.25, 2);
  });

  it('completionScore 포화: 0→0, 큰 값→1 근접, 단조 증가', () => {
    expect(completionScore(0)).toBe(0);
    expect(completionScore(50)).toBeGreaterThan(0.99);
    expect(completionScore(10)).toBeGreaterThan(completionScore(5));
  });

  it('cancellationScore: 노쇼 가중이 취소보다 큼, 0 하한', () => {
    expect(cancellationScore(0, 0, 0)).toBe(1);
    expect(cancellationScore(0, 0, 1)).toBeCloseTo(0.6, 5); // 1-0.4
    expect(cancellationScore(0, 0, 10)).toBe(0); // clamp
    expect(cancellationScore(1, 0, 0)).toBeGreaterThan(cancellationScore(0, 1, 0));
  });

  it('peerScore: 이력 없으면 중립 0.6, 표본 적으면 중립 수축', () => {
    expect(peerScore(null, 0)).toBe(0.6);
    expect(peerScore(5, 0)).toBe(0.6);
    // 평점 5, 표본 5 → raw=1, shrink=1 → 0.6+(1-0.6)*1 = 1.0
    expect(peerScore(5, 5)).toBeCloseTo(1, 5);
    // 평점 5, 표본 1 → shrink=0.2 → 0.6+(1-0.6)*0.2 = 0.68
    expect(peerScore(5, 1)).toBeCloseTo(0.68, 5);
  });

  it('gradeOf 경계: 0.8/0.5/0.3', () => {
    expect(gradeOf(0.8)).toBe('good');
    expect(gradeOf(0.79)).toBe('normal');
    expect(gradeOf(0.5)).toBe('normal');
    expect(gradeOf(0.49)).toBe('watch');
    expect(gradeOf(0.3)).toBe('watch');
    expect(gradeOf(0.29)).toBe('restricted');
  });

  it('ewma: 이력 없으면 초기화, 있으면 가중평균', () => {
    expect(ewma(null, 0.8)).toBe(0.8);
    expect(ewma(0, 0.8)).toBe(0.8);
    expect(ewma(0.5, 1, 0.2)).toBeCloseTo(0.6, 5); // 0.5*0.8 + 1*0.2
  });

  it('movingAvg: 표본 없으면 신규값, 있으면 누적 평균', () => {
    expect(movingAvg(null, 0, 4)).toBe(4);
    expect(movingAvg(4, 1, 2)).toBe(3); // (4*1+2)/2
  });

  it('clamp01 경계', () => {
    expect(clamp01(-1)).toBe(0);
    expect(clamp01(2)).toBe(1);
    expect(clamp01(0.5)).toBe(0.5);
  });
});
