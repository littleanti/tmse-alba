import { RULE_KEYS } from './entities/welfare-rule.entity';

/**
 * WelfareRule 시드 (03_IMPL §M6.1.2) — 연도별·rule_key 별 임계값/수식.
 * 세율·금액·비율의 단일 출처. 서비스/계산기 코드에는 어떤 값도 하드코딩하지 않는다.
 *
 * 이 환경은 DB(시드 실행)가 없으므로, 동일 데이터를 메모리 시드로도 제공해
 * WelfareRuleRepository 가 DB 부재 시 폴백할 수 있게 한다(테스트/데모 결정성 보장).
 * 실 DB 가 붙으면 prisma seed 가 동일 row 를 welfare_rule 에 적재한다.
 */
export interface SeedRule {
  year: number;
  ruleKey: string;
  thresholdValue: number | null;
  formulaJson: Record<string, unknown>;
  sourceNote: string;
  ruleVersion: number;
  effectiveFrom: string;
}

/**
 * 2026년 룰 세트.
 * - daily_wage_withholding v3: 일용근로 원천징수(일 공제 15만, 6% 산출, 55% 세액공제, 지방세 10%, 소액부징수 1천원).
 *   gross=90,000 → taxable=0 → tax=0 → net=90,000 (골든 테스트 고정값).
 * - support_ratio v2: 기관 지원 60%.
 * - employer_share v1: 잔액(gross - support) 부담.
 * - welfare_income_limit v2: 연 한도와 위험 등급 비율.
 */
export const WELFARE_RULE_SEED: SeedRule[] = [
  // ── daily_wage_withholding: 버전 이력(룰 버전별 골든 테스트용으로 v1~v3 보존) ──
  {
    year: 2026,
    ruleKey: RULE_KEYS.DAILY_WAGE_WITHHOLDING,
    thresholdValue: null,
    formulaJson: {
      daily_deduction: 150000,
      income_tax_rate: 0.06,
      tax_credit_rate: 0.55,
      local_tax_rate: 0.1,
      min_withhold: 1000,
    },
    sourceNote: '일용근로소득 원천징수(소득세법 §47의2·§134) — 2026 적용분, 일 공제 150,000원',
    ruleVersion: 3,
    effectiveFrom: '2026-01-01',
  },
  {
    year: 2026,
    ruleKey: RULE_KEYS.DAILY_WAGE_WITHHOLDING,
    thresholdValue: null,
    formulaJson: {
      daily_deduction: 130000,
      income_tax_rate: 0.06,
      tax_credit_rate: 0.55,
      local_tax_rate: 0.1,
      min_withhold: 1000,
    },
    sourceNote: '일용근로소득 원천징수 — 일 공제 130,000원(직전 고시)',
    ruleVersion: 2,
    effectiveFrom: '2026-01-01',
  },
  {
    year: 2026,
    ruleKey: RULE_KEYS.DAILY_WAGE_WITHHOLDING,
    thresholdValue: null,
    formulaJson: {
      daily_deduction: 100000,
      income_tax_rate: 0.06,
      tax_credit_rate: 0.55,
      local_tax_rate: 0.1,
      min_withhold: 1000,
    },
    sourceNote: '일용근로소득 원천징수 — 일 공제 100,000원(과거 버전)',
    ruleVersion: 1,
    effectiveFrom: '2026-01-01',
  },
  // ── support_ratio ──
  {
    year: 2026,
    ruleKey: RULE_KEYS.SUPPORT_RATIO,
    thresholdValue: 0.6,
    formulaJson: { basis: 'gross', note: 'support_amount = round(gross * ratio)' },
    sourceNote: '노인일자리·사회활동지원 사업 지원 비율(내부 정책) — 2026 적용분 60%',
    ruleVersion: 2,
    effectiveFrom: '2026-01-01',
  },
  {
    year: 2026,
    ruleKey: RULE_KEYS.SUPPORT_RATIO,
    thresholdValue: 0.5,
    formulaJson: { basis: 'gross', note: 'support_amount = round(gross * ratio)' },
    sourceNote: '지원 비율 50%(직전 버전)',
    ruleVersion: 1,
    effectiveFrom: '2026-01-01',
  },
  // ── employer_share ──
  {
    year: 2026,
    ruleKey: RULE_KEYS.EMPLOYER_SHARE,
    thresholdValue: null,
    formulaJson: { mode: 'remainder' },
    sourceNote: '구인자 부담 = 세전 일당 - 기관 지원금(잔액 부담)',
    ruleVersion: 1,
    effectiveFrom: '2026-01-01',
  },
  // ── welfare_income_limit ──
  {
    year: 2026,
    ruleKey: RULE_KEYS.WELFARE_INCOME_LIMIT,
    thresholdValue: 1500000,
    formulaJson: {
      caution_ratio: 0.7,
      warn_ratio: 0.85,
      near_limit_ratio: 0.95,
      easy_messages: {
        safe: '아직 여유가 있어요. 올해 받은 돈이 한도보다 충분히 적어요.',
        caution: '올해 받은 돈이 한도에 가까워지고 있어요. 한 번 더 일하기 전에 확인해 주세요.',
        warn: '한도에 거의 다 왔어요. 추가로 일하기 전에 담당자와 꼭 상의해 주세요.',
        near_limit: '한도를 넘기기 직전이에요. 더 일하면 받는 복지에 영향이 있을 수 있어요. 담당자와 먼저 확인해 주세요.',
      },
      disclaimer: '이 안내는 위험 알림이며 복지 수급 자격을 판정하지 않습니다.',
    },
    sourceNote: '복지 소득 위험 임계값(내부 안내 기준) — 자격 판정 아님',
    ruleVersion: 2,
    effectiveFrom: '2026-01-01',
  },
];
