import type { PayoutRuleSet } from '../welfare/welfare-rule.repository';
import type { DailyWageWithholdingFormula } from '../welfare/entities/welfare-rule.entity';

/**
 * 지급 계산기 (03_IMPL §M6.5) — 순수 함수.
 * 어떤 세율·금액·비율도 코드에 하드코딩하지 않는다. 모든 파라미터는 룰(formula_json/threshold_value)로만 주입된다.
 * 외부 의존 없음 → 룰 버전별 골든 테스트로 결정적 검증(03_IMPL §M6.9).
 */

export interface PayoutBreakdown {
  gross: number;
  taxable: number;
  tax: number;
  supportAmount: number; // 기관 지원금
  employerAmount: number; // 구인자 부담액
  net: number; // 시니어 실지급액
  ruleVersions: Record<string, number>;
}

const round0 = (n: number): number => Math.round(n);

/**
 * gross → taxable → tax → support_amount → employer_amount → net.
 * 1) 일용근로 원천세: taxable = max(0, gross - daily_deduction);
 *    incomeTax = taxable * income_tax_rate; afterCredit = incomeTax * (1 - tax_credit_rate);
 *    localTax = afterCredit * local_tax_rate; tax = afterCredit + localTax;
 *    소액부징수(tax < min_withhold) → tax = 0.
 * 2) 지원금/구인자 부담: support = round(gross * support_ratio); employer = gross - support(remainder).
 * 3) net = gross - tax.
 */
export function calculatePayout(grossPerDay: number, rules: PayoutRuleSet): PayoutBreakdown {
  const w = rules.dailyWageWithholding.formulaJson as unknown as DailyWageWithholdingFormula;

  const taxable = Math.max(0, grossPerDay - w.daily_deduction);
  const incomeTax = taxable * w.income_tax_rate;
  const afterCredit = incomeTax * (1 - w.tax_credit_rate);
  const localTax = afterCredit * w.local_tax_rate;
  let tax = afterCredit + localTax;
  if (tax < w.min_withhold) tax = 0; // 소액부징수
  tax = round0(tax);

  // 기관 지원 비율은 threshold_value 가 단일 출처(코드 상수 금지).
  const supportRatio = rules.supportRatio.thresholdValue;
  if (supportRatio == null) {
    throw new Error('support_ratio rule missing threshold_value');
  }
  const supportAmount = round0(grossPerDay * supportRatio);

  // 구인자 부담: employer_share formula. 현재 mode=remainder(gross - support)만 지원.
  // 향후 'fixed'|'rate' 확장 시 분기 추가. 미지원 모드는 명시적 예외(잘못된 룰 조용히 통과 방지).
  const employerMode = (rules.employerShare.formulaJson as { mode?: string }).mode ?? 'remainder';
  if (employerMode !== 'remainder') {
    throw new Error(`unsupported employer_share mode: ${employerMode}`);
  }
  const employerAmount = round0(grossPerDay - supportAmount);

  const net = round0(grossPerDay - tax);

  return {
    gross: round0(grossPerDay),
    taxable: round0(taxable),
    tax,
    supportAmount,
    employerAmount,
    net,
    ruleVersions: {
      daily_wage_withholding: rules.dailyWageWithholding.ruleVersion,
      support_ratio: rules.supportRatio.ruleVersion,
      employer_share: rules.employerShare.ruleVersion,
    },
  };
}
