/**
 * M5 통근·출근 도메인 enum 상수 (03_IMPL §M5.3.1).
 * Prisma 생성 enum 과 값이 일치한다. DTO/서비스/순수함수가 Prisma client 에
 * 직접 의존하지 않도록 본 파일의 리터럴 유니온을 단일 진실원천으로 사용한다.
 */

/** MobilityPlan.status — 통근 계획 상태 머신(03_IMPL §M5.9). */
export const MOBILITY_STATUSES = ['planned', 'boarding', 'arrived', 'failed'] as const;
export type MobilityStatus = (typeof MOBILITY_STATUSES)[number];

/** BoardingEvent.method — 탑승 방식. nfc/ble 는 PoC 전 ENABLE_NFC_BLE=false 시 422. */
export const BOARDING_METHODS = ['qr', 'nfc', 'gps', 'ble'] as const;
export type BoardingMethod = (typeof BOARDING_METHODS)[number];

/** AttendanceEvent.type — 출근/퇴근 구분. */
export const ATTENDANCE_TYPES = ['check_in', 'check_out'] as const;
export type AttendanceType = (typeof ATTENDANCE_TYPES)[number];

/** AttendanceEvent.method — 출근 기록 방식. */
export const ATTENDANCE_METHODS = ['qr', 'nfc', 'gps', 'employer_confirm'] as const;
export type AttendanceMethod = (typeof ATTENDANCE_METHODS)[number];

/** WorkCompletionProof.status — §8.4 임계값 3분기 1:1 보존. */
export const PROOF_STATUSES = [
  'pending',
  'pending_auto_retry',
  'verified',
  'rejected_or_no_show',
] as const;
export type ProofStatus = (typeof PROOF_STATUSES)[number];

/** method 별 기본 confidence(03_IMPL §M5.6.1). 통과 시 부여. */
export const METHOD_CONFIDENCE: Record<BoardingMethod | 'employer_confirm', number> = {
  qr: 0.95,
  nfc: 0.95,
  gps: 0.7,
  ble: 0.6,
  employer_confirm: 1.0,
} as const;

/** RiskSignal 유형(M7 소유 테이블, 본 마일스톤은 Port 로만 발행). */
export const RISK_TYPES = ['mobility', 'attendance'] as const;
export type RiskType = (typeof RISK_TYPES)[number];

/** 미탑승·지연 사유(MatchFallbackPort/RiskSignalPort 입력). */
export type MobilityRiskReason = 'no_boarding' | 'delay';

/**
 * 외부 응답 호환 매핑(03_IMPL §M5.3.1): rejected_or_no_show → rejected 로도 노출 가능.
 * 내부 enum 은 3분기를 보존하되, 호환 응답이 필요한 곳에서 본 함수로 단순화한다.
 */
export function toCompatProofStatus(
  status: ProofStatus,
): 'pending' | 'verified' | 'rejected' {
  switch (status) {
    case 'verified':
      return 'verified';
    case 'rejected_or_no_show':
      return 'rejected';
    default:
      return 'pending'; // pending | pending_auto_retry
  }
}
