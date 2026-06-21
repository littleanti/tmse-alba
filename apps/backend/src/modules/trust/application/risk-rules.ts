/**
 * 위험 신호 규칙 → severity/auto_action 매핑 테이블 (03_IMPL §M7.5.3) — 순수 데이터.
 * RiskService 는 reason(규칙 키)으로 본 테이블을 조회해 type/severity/auto_action 을 확정한다.
 * 규칙 추가/조정은 이 한 곳에서만 한다(서비스 본문에 분기 금지). 단위 테스트로 매핑 보존(T11).
 */
import type { RiskAutoAction, RiskSeverity, RiskSignalType } from '../enums/trust.enums';

/** 규칙 버전(매핑 변경 추적). RiskSignal.rule_version 에 기록. */
export const RISK_RULE_VERSION = 'risk-2026.1';

export interface RiskRule {
  type: RiskSignalType;
  severity: RiskSeverity;
  autoAction: RiskAutoAction;
}

/**
 * 규칙 키(reason) → 규칙. M5/M6 가 발행하는 reason 문자열도 여기에 매핑된다.
 * (예: M5 RiskSignalPort 가 보내는 'no_boarding', 'rejected_or_no_show'.)
 */
export const RISK_RULES = {
  // ── attendance ─────────────────────────────────────────────
  no_show: { type: 'attendance', severity: 'block', autoAction: 'rank_down' },
  repeated_no_show: { type: 'attendance', severity: 'block', autoAction: 'block_match' },
  late_cancellation: { type: 'attendance', severity: 'warn', autoAction: 'rank_down' },
  rejected_or_no_show: { type: 'attendance', severity: 'block', autoAction: 'rank_down' },
  // ── mobility (노쇼 예방) ────────────────────────────────────
  mobility_score_low: { type: 'mobility', severity: 'warn', autoAction: 'require_confirm' },
  mobility_score_block: { type: 'mobility', severity: 'block', autoAction: 'block_match' },
  no_boarding_detected: { type: 'mobility', severity: 'warn', autoAction: 'trigger_alt_search' },
  no_boarding: { type: 'mobility', severity: 'warn', autoAction: 'trigger_alt_search' },
  delay: { type: 'mobility', severity: 'warn', autoAction: 'trigger_alt_search' },
  // ── welfare (M6 연동) ──────────────────────────────────────
  welfare_income_near_threshold: {
    type: 'welfare',
    severity: 'warn',
    autoAction: 'require_confirm',
  },
  welfare_income_over_threshold: {
    type: 'welfare',
    severity: 'block',
    autoAction: 'block_apply',
  },
  // ── safety (PRD §11.3) ─────────────────────────────────────
  high_risk_work_warn: { type: 'safety', severity: 'warn', autoAction: 'notify_user' },
  high_risk_work_block: { type: 'safety', severity: 'block', autoAction: 'block_match' },
  family_departure: { type: 'safety', severity: 'info', autoAction: 'notify_family' },
  family_arrival: { type: 'safety', severity: 'info', autoAction: 'notify_family' },
  family_return_home: { type: 'safety', severity: 'info', autoAction: 'notify_family' },
  safety_incident: { type: 'safety', severity: 'block', autoAction: 'notify_family' },
  // ── payout (M6 연동) ───────────────────────────────────────
  payout_failed: { type: 'payout', severity: 'warn', autoAction: 'hold_payout' },
} as const satisfies Record<string, RiskRule>;

export type RiskReason = keyof typeof RISK_RULES;

/** 미확인 reason 폴백(정보성, 조치 없음). 잘못된 키로 인한 부팅/런타임 파손 방지. */
export const FALLBACK_RULE: RiskRule = { type: 'attendance', severity: 'info', autoAction: 'none' };

/** reason → 규칙 조회. 미등록 키는 폴백(info/none)으로 흡수한다. */
export function resolveRiskRule(reason: string): RiskRule {
  return (RISK_RULES as Record<string, RiskRule>)[reason] ?? FALLBACK_RULE;
}

/** severity='block' 규칙 키 여부(하드필터 판정 보조). */
export function isBlockReason(reason: string): boolean {
  return resolveRiskRule(reason).severity === 'block';
}
