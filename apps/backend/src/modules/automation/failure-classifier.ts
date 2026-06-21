/**
 * 자동화 실패 분류기 (03_IMPL §M9.5 / TRD §10.1) — 순수 함수.
 *
 * 5개 유형: stt(음성), mobility(통근), attendance(출근검증), payout(지급), welfare(복지).
 * 원인(cause_key)은 'type.reason' 형태로 정규화해 집계 단위로 쓴다(예: 'payout.pg_timeout').
 */

export type AutomationFailureType = 'stt' | 'mobility' | 'attendance' | 'payout' | 'welfare';

export const AUTOMATION_FAILURE_TYPES: readonly AutomationFailureType[] = [
  'stt',
  'mobility',
  'attendance',
  'payout',
  'welfare',
] as const;

/** type 이 유효한 5종 중 하나인지. */
export function isAutomationFailureType(v: string): v is AutomationFailureType {
  return (AUTOMATION_FAILURE_TYPES as readonly string[]).includes(v);
}

/**
 * 원인 키 정규화: 'type.reason'. reason 은 소문자·영숫자/언더스코어만 남기고 길이 제한(스키마 VARCHAR(64)).
 * 동일 의미의 원인이 동일 키로 집계되도록 공백/대소문자/특수문자를 평탄화한다.
 */
export function normalizeCauseKey(type: AutomationFailureType, reason: string): string {
  const slug = reason
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
  return `${type}.${slug || 'unknown'}`;
}

/** 비재시도성(즉시 held) 원인 판정 (03_IMPL §M9.7.4). 계좌오류 등은 재시도 무의미. */
const NON_RETRYABLE_REASONS = new Set([
  'account_invalid',
  'account_closed',
  'kyc_failed',
  'limit_exceeded',
  'duplicate_payout',
]);

export function isRetryableCause(causeKey: string): boolean {
  const reason = causeKey.includes('.') ? causeKey.split('.').slice(1).join('.') : causeKey;
  return !NON_RETRYABLE_REASONS.has(reason);
}

/** 장애 알림 대상 여부 (03_IMPL §M9.5.5 표): 지급/외부 API/알림 실패. */
export function isAlertable(type: AutomationFailureType, causeKey: string): boolean {
  if (type === 'payout') return true; // 지급 실패는 항상 알림
  return causeKey.includes('ext_api') || causeKey.includes('notify') || causeKey.includes('webhook');
}
