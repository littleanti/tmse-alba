import {
  DISTANCE_SCORE_DMAX_M,
  SCORE_WEIGHTS,
  clamp01,
  distanceScore,
  mobilitySuccessScore,
  scheduleFitScore,
  totalScore,
  trustScore,
  welfareSafetyScore,
  workFitScore,
  type ScoreBreakdown,
} from './scoring';

describe('scoring (M4 §7, 순수 함수)', () => {
  describe('clamp01', () => {
    it('범위를 [0,1] 로 자른다', () => {
      expect(clamp01(-0.5)).toBe(0);
      expect(clamp01(1.5)).toBe(1);
      expect(clamp01(0.3)).toBe(0.3);
    });
  });

  describe('distanceScore (T2)', () => {
    it('distance=0 → 1.0', () => {
      expect(distanceScore(0)).toBe(1);
    });
    it('distance=dMax → 0.0', () => {
      expect(distanceScore(DISTANCE_SCORE_DMAX_M)).toBe(0);
    });
    it('distance>dMax → 0.0 (clamp)', () => {
      expect(distanceScore(DISTANCE_SCORE_DMAX_M + 5000)).toBe(0);
    });
    it('중간값 선형 감쇠', () => {
      expect(distanceScore(5000)).toBeCloseTo(0.5, 6);
    });
  });

  describe('workFitScore (T5)', () => {
    it('회피 작업이면 0', () => {
      expect(workFitScore('harvest', ['harvest'], ['harvest'])).toBe(0);
    });
    it('선호 일치 1.0', () => {
      expect(workFitScore('harvest', ['harvest'], [])).toBe(1.0);
    });
    it('무관 0.6', () => {
      expect(workFitScore('cleaning', ['harvest'], [])).toBe(0.6);
    });
  });

  describe('mobilitySuccessScore (T8)', () => {
    it('픽업有가 동일 거리에서 +0.15', () => {
      const noPickup = mobilitySuccessScore(3000, false);
      const pickup = mobilitySuccessScore(3000, true);
      expect(pickup - noPickup).toBeCloseTo(0.15, 6);
    });
    it('clamp: 픽업 버퍼가 1.0 을 넘지 않음', () => {
      expect(mobilitySuccessScore(0, true)).toBe(1);
    });
    it('반경(15km) 밖이면 base 0, 픽업 버퍼만', () => {
      expect(mobilitySuccessScore(20000, true)).toBeCloseTo(0.15, 6);
      expect(mobilitySuccessScore(20000, false)).toBe(0);
    });
  });

  describe('scheduleFitScore', () => {
    it('any → 0.8', () => {
      expect(scheduleFitScore('any', '07:00')).toBe(0.8);
    });
    it('morning 요청 + 오전 시작 → 1.0', () => {
      expect(scheduleFitScore('morning', '07:00')).toBe(1.0);
    });
    it('morning 요청 + 오후 시작 → 0.4', () => {
      expect(scheduleFitScore('morning', '14:00')).toBe(0.4);
    });
    it('afternoon 요청 + 오후 시작 → 1.0', () => {
      expect(scheduleFitScore('afternoon', '13:00')).toBe(1.0);
    });
    it('정오(12:00)는 오후로 본다', () => {
      expect(scheduleFitScore('afternoon', '12:00')).toBe(1.0);
      expect(scheduleFitScore('morning', '12:00')).toBe(0.4);
    });
  });

  describe('trust/welfare score', () => {
    it('정규화 점수 그대로 clamp', () => {
      expect(trustScore({ score: 0.7, band: 'mid', isRestricted: false })).toBe(0.7);
      expect(trustScore({ score: 1.5, band: 'high', isRestricted: false })).toBe(1);
      expect(
        welfareSafetyScore({ safetyScore: 0.65, isBlocked: false, ruleVersion: 'x' }),
      ).toBe(0.65);
    });
  });

  describe('totalScore (T13 가중합 정확도)', () => {
    it('가중치 합 = 1.0', () => {
      const sum = Object.values(SCORE_WEIGHTS).reduce((a, b) => a + b, 0);
      expect(sum).toBeCloseTo(1.0, 6);
    });

    it('알려진 breakdown → Σ(가중치×점수) ±0.0001', () => {
      const b: ScoreBreakdown = {
        distance_score: 0.84,
        work_fit_score: 1.0,
        mobility_success_score: 0.78,
        schedule_fit_score: 0.9,
        trust_score: 0.7,
        welfare_safety_score: 0.65,
      };
      const expected =
        0.25 * 0.84 + 0.2 * 1.0 + 0.2 * 0.78 + 0.15 * 0.9 + 0.1 * 0.7 + 0.1 * 0.65;
      expect(totalScore(b)).toBeCloseTo(expected, 4);
    });

    it('모든 점수 1.0 이면 가중합 1.0', () => {
      const b: ScoreBreakdown = {
        distance_score: 1,
        work_fit_score: 1,
        mobility_success_score: 1,
        schedule_fit_score: 1,
        trust_score: 1,
        welfare_safety_score: 1,
      };
      expect(totalScore(b)).toBe(1);
    });
  });
});
