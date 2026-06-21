import { calculatePayout } from './payout-calculator';
import type { PayoutRuleSet } from '../welfare/welfare-rule.repository';
import type { WelfareRuleRow } from '../welfare/entities/welfare-rule.entity';

/**
 * PayoutCalculator 골든 테스트 (03_IMPL §M6.9).
 * 룰 버전별 고정값 일치 + 하드코딩 없음(룰만 바꾸면 결과가 룰을 따라 변함) 확인.
 * 어떤 세율/금액도 테스트에서 코드 상수로 기대하지 않고, 룰 파라미터로부터 유도된 값과 비교한다.
 */

function withholding(version: number, dailyDeduction: number): WelfareRuleRow {
  return {
    id: `dww-v${version}`,
    year: 2026,
    ruleKey: 'daily_wage_withholding',
    thresholdValue: null,
    formulaJson: {
      daily_deduction: dailyDeduction,
      income_tax_rate: 0.06,
      tax_credit_rate: 0.55,
      local_tax_rate: 0.1,
      min_withhold: 1000,
    },
    sourceNote: null,
    ruleVersion: version,
    effectiveFrom: '2026-01-01',
  };
}

function supportRatio(version: number, ratio: number): WelfareRuleRow {
  return {
    id: `sr-v${version}`,
    year: 2026,
    ruleKey: 'support_ratio',
    thresholdValue: ratio,
    formulaJson: { basis: 'gross' },
    sourceNote: null,
    ruleVersion: version,
    effectiveFrom: '2026-01-01',
  };
}

const employerShare: WelfareRuleRow = {
  id: 'es-v1',
  year: 2026,
  ruleKey: 'employer_share',
  thresholdValue: null,
  formulaJson: { mode: 'remainder' },
  sourceNote: null,
  ruleVersion: 1,
  effectiveFrom: '2026-01-01',
};

function ruleSet(dww: WelfareRuleRow, sr: WelfareRuleRow): PayoutRuleSet {
  return { dailyWageWithholding: dww, supportRatio: sr, employerShare };
}

describe('calculatePayout (룰 버전별 골든)', () => {
  it('v3(일공제 150,000) gross=90,000 → 소액부징수로 tax=0, net=90,000', () => {
    const b = calculatePayout(90000, ruleSet(withholding(3, 150000), supportRatio(2, 0.6)));
    // taxable = max(0, 90000-150000) = 0 → tax=0
    expect(b.taxable).toBe(0);
    expect(b.tax).toBe(0);
    expect(b.net).toBe(90000);
    // support = round(90000*0.6)=54000, employer = 90000-54000=36000
    expect(b.supportAmount).toBe(54000);
    expect(b.employerAmount).toBe(36000);
    expect(b.ruleVersions).toEqual({
      daily_wage_withholding: 3,
      support_ratio: 2,
      employer_share: 1,
    });
  });

  it('v1(일공제 100,000) gross=200,000 → 룰 파라미터로 유도한 tax 와 일치(하드코딩 없음 확인)', () => {
    const dww = withholding(1, 100000);
    const sr = supportRatio(1, 0.5);
    const b = calculatePayout(200000, ruleSet(dww, sr));

    // 코드 상수가 아니라 룰 파라미터로 기대값을 재계산해 비교한다.
    const f = dww.formulaJson as any;
    const taxable = Math.max(0, 200000 - f.daily_deduction);
    const incomeTax = taxable * f.income_tax_rate;
    const afterCredit = incomeTax * (1 - f.tax_credit_rate);
    const localTax = afterCredit * f.local_tax_rate;
    let expectedTax = afterCredit + localTax;
    if (expectedTax < f.min_withhold) expectedTax = 0;
    expectedTax = Math.round(expectedTax);

    expect(b.taxable).toBe(Math.round(taxable));
    expect(b.tax).toBe(expectedTax);
    expect(b.net).toBe(200000 - expectedTax);
    expect(b.supportAmount).toBe(Math.round(200000 * 0.5));
    expect(b.employerAmount).toBe(200000 - Math.round(200000 * 0.5));
  });

  it('소액부징수: 산출세액 < min_withhold 면 tax=0', () => {
    // gross 가 공제보다 약간만 커서 산출세액이 1,000원 미만이 되는 케이스.
    const b = calculatePayout(150500, ruleSet(withholding(3, 150000), supportRatio(2, 0.6)));
    // taxable=500, incomeTax=30, afterCredit=13.5, localTax=1.35, tax≈14.85 < 1000 → 0
    expect(b.tax).toBe(0);
    expect(b.net).toBe(150500);
  });

  it('동일 gross 라도 support_ratio 룰을 바꾸면 지원/부담이 룰을 따라 변한다(하드코딩 없음)', () => {
    const a = calculatePayout(100000, ruleSet(withholding(3, 150000), supportRatio(1, 0.5)));
    const c = calculatePayout(100000, ruleSet(withholding(3, 150000), supportRatio(2, 0.6)));
    expect(a.supportAmount).toBe(50000);
    expect(c.supportAmount).toBe(60000);
    expect(a.employerAmount).toBe(50000);
    expect(c.employerAmount).toBe(40000);
  });

  it('support_ratio.threshold_value 가 없으면 예외(룰 필수)', () => {
    const broken = supportRatio(9, null as unknown as number);
    expect(() => calculatePayout(90000, ruleSet(withholding(3, 150000), broken))).toThrow();
  });
});
