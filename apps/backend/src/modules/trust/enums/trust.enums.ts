/**
 * Trust/Risk 도메인 enum 상수 (03_IMPL §M7.2).
 * Prisma 생성 enum 과 값이 일치한다. DTO/서비스/순수함수가 Prisma client 에
 * 직접 의존하지 않도록 본 파일의 리터럴 유니온을 단일 진실원천으로 사용한다.
 */

/** RiskSignal.type — 위험 신호 영역. */
export const RISK_SIGNAL_TYPES = [
  'welfare',
  'mobility',
  'attendance',
  'payout',
  'safety',
] as const;
export type RiskSignalType = (typeof RISK_SIGNAL_TYPES)[number];

/** RiskSignal.severity — info(정보) / warn(경고) / block(하드 차단). */
export const RISK_SEVERITIES = ['info', 'warn', 'block'] as const;
export type RiskSeverity = (typeof RISK_SEVERITIES)[number];

/** RiskSignal.auto_action — 신호 발생 시 자동 집행 액션(03_IMPL §M7.2). */
export const RISK_AUTO_ACTIONS = [
  'none', // 정보성, 조치 없음
  'notify_user', // 사용자 알림
  'notify_family', // 가족 선택 알림(출발/도착/귀가/이상)
  'rank_down', // 매칭 점수 가산점 하향
  'require_confirm', // 신청/확정 전 추가 확인 요구
  'block_match', // 매칭 하드필터에서 후보 제외
  'block_apply', // 신청 자체 차단
  'trigger_alt_search', // 대체 후보 자동 탐색 트리거(미탑승 등)
  'hold_payout', // 지급 보류(M6 연동)
] as const;
export type RiskAutoAction = (typeof RISK_AUTO_ACTIONS)[number];

/**
 * 신뢰 점수 등급(03_IMPL §M7.5.1, 매칭/표시용).
 * score >= 0.8 → good, 0.5~0.8 → normal, 0.3~0.5 → watch, < 0.3 → restricted.
 * 시니어에게는 수치/등급을 직접 노출하지 않는다(비낙인 원칙 PRD §11.2).
 */
export const TRUST_GRADES = ['good', 'normal', 'watch', 'restricted'] as const;
export type TrustGrade = (typeof TRUST_GRADES)[number];
