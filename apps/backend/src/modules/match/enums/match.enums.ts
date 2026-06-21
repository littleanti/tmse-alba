/**
 * Match 도메인 enum 상수 (03_IMPL §M4.2/§M4.3).
 * Prisma 생성 enum 과 값이 일치한다. DTO/서비스/순수함수가 Prisma client 에
 * 직접 의존하지 않도록 본 파일의 리터럴 유니온을 단일 진실원천으로 사용한다.
 */

/** MatchRecommendation.status — 후보 노출/수락/만료. */
export const MATCH_RECO_STATUSES = ['shown', 'accepted', 'expired'] as const;
export type MatchRecoStatus = (typeof MATCH_RECO_STATUSES)[number];

/** Application.status — 신청 상태 머신(03_IMPL §M4.2). */
export const APPLICATION_STATUSES = [
  'applied',
  'confirmed',
  'cancelled',
  'no_show',
  'completed',
] as const;
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

/** 취소 사유 코드(Application.cancel_reason). */
export const CANCEL_REASONS = [
  'senior_cancel',
  'expired',
  'capacity_full',
  'rule_block',
] as const;
export type CancelReason = (typeof CANCEL_REASONS)[number];

/** auto-search time_window(요청 슬롯). 'any' 는 무관. */
export const TIME_WINDOWS = ['morning', 'afternoon', 'any'] as const;
export type TimeWindow = (typeof TIME_WINDOWS)[number];

/** EventBusPort 가 발행하는 이벤트 토픽. */
export const MATCH_EVENTS = [
  'application.confirmed',
  'application.cancelled',
  'job.filled',
] as const;
export type MatchEvent = (typeof MATCH_EVENTS)[number];
