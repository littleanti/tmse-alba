/**
 * WelfareRule 도메인 타입 (03_IMPL §M6.2.1).
 * 세율·금액·비율의 단일 출처. 코드 어디에도 하드코딩하지 않는다.
 */

/** 표준 rule_key 집합(03_IMPL §M6.2.1 주석). 문자열 오타 방지용 상수. */
export const RULE_KEYS = {
  /** 일용근로 원천세 파라미터(formula_json). */
  DAILY_WAGE_WITHHOLDING: 'daily_wage_withholding',
  /** 기관 지원 비율(threshold_value = 비율). */
  SUPPORT_RATIO: 'support_ratio',
  /** 구인자 부담 산식(formula_json). */
  EMPLOYER_SHARE: 'employer_share',
  /** 복지 소득 위험 임계값(threshold_value = 연 한도, formula_json = 등급 구간). */
  WELFARE_INCOME_LIMIT: 'welfare_income_limit',
} as const;

export type RuleKey = (typeof RULE_KEYS)[keyof typeof RULE_KEYS];

/** 일용근로 원천세 formula_json 스키마(03_IMPL §M6.2.1 예시). */
export interface DailyWageWithholdingFormula {
  daily_deduction: number; // 일 공제액
  income_tax_rate: number; // 산출세액 세율
  tax_credit_rate: number; // 근로소득세액공제율
  local_tax_rate: number; // 지방소득세(소득세 대비)
  min_withhold: number; // 소액부징수 기준
}

/** 구인자 부담 산식 formula_json 스키마. employer_amount = gross - support_amount 가 기본. */
export interface EmployerShareFormula {
  mode: 'remainder'; // gross - support_amount(잔액 부담). 향후 'fixed'|'rate' 확장 여지.
}

/** 복지 소득 위험 임계값 formula_json 스키마(등급 구간 비율). */
export interface WelfareIncomeLimitFormula {
  // 누적/한도 비율(ratio = cumulative / threshold)이 각 임계 이상이면 해당 등급.
  caution_ratio: number; // 예: 0.7 이상 → caution
  warn_ratio: number; // 예: 0.85 이상 → warn
  near_limit_ratio: number; // 예: 0.95 이상 → near_limit
  easy_messages: {
    safe: string;
    caution: string;
    warn: string;
    near_limit: string;
  };
  disclaimer: string; // "자격 판정 아님" 고지
}

/** 룰 1행(로더 resolve 결과). formula_json 은 rule_key 별 스키마. */
export interface WelfareRuleRow {
  id: string;
  year: number;
  ruleKey: string;
  thresholdValue: number | null;
  formulaJson: Record<string, unknown>;
  sourceNote: string | null;
  ruleVersion: number;
  effectiveFrom: string;
}
