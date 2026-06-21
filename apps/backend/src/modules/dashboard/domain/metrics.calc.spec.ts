import {
  computeMetrics,
  ratio,
  count,
  METRIC_KEYS,
  type MetricSourceCounts,
} from './metrics.calc';
import type { PayoutRow } from './budget.calc';

const baseCounts: MetricSourceCounts = {
  autoApplyCompleted: 142,
  applyAttempts: 173,
  applicationsConfirmed: 142,
  recommendationsApplied: 61,
  boardingsDone: 55,
  boardingsRequired: 61,
  checkIns: 53,
  completionsVerified: 50,
  completionsTotal: 53,
  payoutsPaid: 49,
  payoutsRequested: 50,
  noShows: 4,
  participants: 118,
  highRiskAlerts: 3,
};

const payouts: PayoutRow[] = [
  { status: 'paid', supportAmount: 24800000, employerAmount: 6200000 },
];

/** ratio 헬퍼: 분모 0 안전 (03_IMPL §M8.5.2). */
describe('ratio helper', () => {
  it('정상 비율 4자리 반올림', () => {
    expect(ratio(1, 3).value).toBe(0.3333);
  });
  it('분모 0 → value=0, 예외 없음', () => {
    expect(ratio(5, 0)).toEqual({ value: 0, numerator: 5, denominator: 0 });
  });
  it('count 는 분모 null', () => {
    expect(count(118)).toEqual({ value: 118, numerator: 118, denominator: null });
  });
});

/** 핵심 지표 10종 산출 정합성 (03_IMPL §M8.11 "지표 정합성"). */
describe('computeMetrics', () => {
  it('10종 키를 모두 산출한다', () => {
    const m = computeMetrics(baseCounts, { programBudget: 100000000, payouts });
    for (const key of METRIC_KEYS) {
      expect(m[key]).toBeDefined();
    }
    expect(Object.keys(m).length).toBe(10);
  });

  it('각 지표가 분자/분모 정의대로 산출된다(원천 직접 계산과 일치)', () => {
    const m = computeMetrics(baseCounts, { programBudget: 100000000, payouts });
    // 직접 계산값과 일치 검증.
    expect(m.auto_apply_completion_rate.value).toBe(+(142 / 173).toFixed(4));
    expect(m.match_confirmation_rate.value).toBe(+(142 / 61).toFixed(4));
    expect(m.boarding_confirmation_rate.value).toBe(+(55 / 61).toFixed(4));
    expect(m.checkin_confirmation_rate.value).toBe(+(53 / 142).toFixed(4));
    expect(m.work_completion_verification_rate.value).toBe(+(50 / 53).toFixed(4));
    expect(m.payout_success_rate.value).toBe(+(49 / 50).toFixed(4));
    expect(m.no_show_rate.value).toBe(+(4 / 142).toFixed(4));
    expect(m.participant_count.value).toBe(118);
    expect(m.high_risk_alert_count.value).toBe(3);
  });

  it('budget_execution_rate 분자=executed, 분모=배정 예산', () => {
    const m = computeMetrics(baseCounts, { programBudget: 100000000, payouts });
    expect(m.budget_execution_rate.numerator).toBe(31000000);
    expect(m.budget_execution_rate.denominator).toBe(100000000);
    expect(m.budget_execution_rate.value).toBe(0.31);
  });

  it('데이터 없음(모든 분모 0) → 비율 지표 value=0, 예외 없음', () => {
    const empty: MetricSourceCounts = {
      autoApplyCompleted: 0,
      applyAttempts: 0,
      applicationsConfirmed: 0,
      recommendationsApplied: 0,
      boardingsDone: 0,
      boardingsRequired: 0,
      checkIns: 0,
      completionsVerified: 0,
      completionsTotal: 0,
      payoutsPaid: 0,
      payoutsRequested: 0,
      noShows: 0,
      participants: 0,
      highRiskAlerts: 0,
    };
    const m = computeMetrics(empty, { programBudget: 0, payouts: [] });
    expect(m.auto_apply_completion_rate.value).toBe(0);
    expect(m.payout_success_rate.value).toBe(0);
    expect(m.budget_execution_rate.value).toBe(0);
    expect(m.participant_count.value).toBe(0);
  });
});
