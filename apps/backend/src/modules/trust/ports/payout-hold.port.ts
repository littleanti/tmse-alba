/**
 * PayoutHoldPort (03_IMPL §M7.5.3) — payout_failed 신호 시 지급 보류 위임(M6 연동, 주입).
 * 본 마일스톤은 로그 스텁. M6 Payout 의 보류 API 확정 후 어댑터 교체(발행 지점은 M7 고정).
 */
export const PAYOUT_HOLD_PORT = Symbol('PAYOUT_HOLD_PORT');

export interface PayoutHoldPort {
  hold(jobId: string | null, userId: string, reason: string): Promise<void>;
}
