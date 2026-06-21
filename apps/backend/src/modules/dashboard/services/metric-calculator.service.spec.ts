import { MetricCalculatorService } from './metric-calculator.service';
import { FakeMetricSource, type FakeSeed } from '../testing/fake-metric-source';
import { dayPeriod } from '../domain/period';
import type { PayoutRow } from '../domain/budget.calc';

const period = dayPeriod(new Date('2026-06-17T05:00:00Z'), 'daily');

const payouts: PayoutRow[] = [
  { status: 'paid', supportAmount: 24800000, employerAmount: 6200000 },
  { status: 'failed', supportAmount: 1000, employerAmount: 1000 },
];

const seed: FakeSeed = {
  programs: [
    {
      id: 'prog-7',
      agencyId: 'agency-12',
      programName: '2026 가을 수확 시니어 일자리',
      budgetCode: 'AGRI-2026-FALL',
      periodStart: new Date('2026-09-01'),
      periodEnd: new Date('2026-11-30'),
      supportPolicy: {},
      ruleVersion: 'welfare-2026.1',
      budgetTotal: 100000000,
    },
  ],
  payoutsByProgram: { 'prog-7': payouts },
  countsByScopeKey: {
    'agency-12:prog-7': {
      autoApply: { completed: 142, attempts: 173 },
      matchConfirmation: { confirmed: 142, applied: 61 },
      boardings: { done: 55, required: 61 },
      checkIns: 53,
      completions: { verified: 50, total: 53 },
      payouts: { paid: 49, pending: 1, failed: 1, held: 0, requested: 50 },
      noShows: 4,
      participants: 118,
      highRiskAlerts: 3,
    },
  },
};

/** MetricCalculator vs 원천 직접 집계 일치 (03_IMPL §M8.11 "지표 정합성"). */
describe('MetricCalculatorService', () => {
  const calc = new MetricCalculatorService(new FakeMetricSource(seed));

  it('사업 스코프 10종 지표가 원천 카운트 직접 계산과 일치', async () => {
    const { bundle, ruleVersion } = await calc.computeAll('agency-12', 'prog-7', period);

    expect(bundle.auto_apply_completion_rate.value).toBe(+(142 / 173).toFixed(4));
    expect(bundle.match_confirmation_rate.value).toBe(+(142 / 61).toFixed(4));
    expect(bundle.boarding_confirmation_rate.value).toBe(+(55 / 61).toFixed(4));
    expect(bundle.checkin_confirmation_rate.value).toBe(+(53 / 142).toFixed(4));
    expect(bundle.work_completion_verification_rate.value).toBe(+(50 / 53).toFixed(4));
    expect(bundle.payout_success_rate.value).toBe(+(49 / 50).toFixed(4));
    expect(bundle.no_show_rate.value).toBe(+(4 / 142).toFixed(4));
    expect(bundle.participant_count.value).toBe(118);
    expect(bundle.high_risk_alert_count.value).toBe(3);

    // 예산: paid 만 합산(31,000,000) / 100,000,000.
    expect(bundle.budget_execution_rate.value).toBe(0.31);
    expect(bundle.budget_execution_rate.numerator).toBe(31000000);
    expect(ruleVersion).toBe('welfare-2026.1');
  });

  it('기관 전체 롤업(programId=null)은 소속 사업 예산 합산', async () => {
    const { bundle } = await calc.computeAll('agency-12', null, period);
    // agency 스코프 카운트는 시드 없음 → 0 이지만 예산은 사업 합(100,000,000), 집행은 payout 합.
    expect(bundle.budget_execution_rate.denominator).toBe(100000000);
    expect(bundle.budget_execution_rate.numerator).toBe(31000000);
  });
});
