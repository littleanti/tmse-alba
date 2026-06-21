/**
 * PayoutTriggerPort (03_IMPL §M5.5) — verified 시 지급 트리거(주입).
 * 멱등키는 Payout(M6) 책임. 본 마일스톤은 로그 스텁. M6 Payout 구현 후 어댑터 교체.
 */
export const PAYOUT_TRIGGER_PORT = Symbol('PAYOUT_TRIGGER_PORT');

export interface PayoutTriggerPort {
  triggerForCompletion(applicationId: string, proofId: string): Promise<void>;
}
