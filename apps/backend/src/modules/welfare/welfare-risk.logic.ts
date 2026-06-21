import type { WelfareLevel } from './ports/welfare.port';
import type { WelfareIncomeLimitFormula, WelfareRuleRow } from './entities/welfare-rule.entity';

/**
 * 복지 위험 등급 산출 (03_IMPL §M6.9) — 순수 함수.
 * 임계 비율·메시지·고지는 모두 welfare_income_limit 룰에서만 온다(코드 하드코딩 금지).
 * ratio = cumulativeIncome / threshold 를 등급 구간과 비교한다(>= 분기).
 */
export interface WelfareRiskOutput {
  level: WelfareLevel;
  easyMessage: string;
  disclaimer: string;
  threshold: number;
  ruleVersion: number;
  ruleKey: string;
}

export function evaluateWelfareRisk(
  cumulativeIncome: number,
  rule: WelfareRuleRow,
): WelfareRiskOutput {
  const threshold = rule.thresholdValue;
  if (threshold == null || threshold <= 0) {
    throw new Error('welfare_income_limit rule missing threshold_value');
  }
  const f = rule.formulaJson as unknown as WelfareIncomeLimitFormula;
  const ratio = cumulativeIncome / threshold;

  let level: WelfareLevel;
  if (ratio >= f.near_limit_ratio) level = 'near_limit';
  else if (ratio >= f.warn_ratio) level = 'warn';
  else if (ratio >= f.caution_ratio) level = 'caution';
  else level = 'safe';

  return {
    level,
    easyMessage: f.easy_messages[level],
    disclaimer: f.disclaimer,
    threshold,
    ruleVersion: rule.ruleVersion,
    ruleKey: rule.ruleKey,
  };
}
