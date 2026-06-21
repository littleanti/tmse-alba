/**
 * PayoutGateway 포트 (03_IMPL §M6.4/§M6.7) — PG/은행 지급 추상화.
 * 실연동은 전자금융 규제 게이트 통과 전까지 금지. MockPayoutGateway 로만 동작한다.
 * 비즈니스 로직(계산·상태머신·멱등)은 어댑터 교체와 무관하게 동일하게 동작해야 한다.
 */
export const PAYOUT_GATEWAY = Symbol('PAYOUT_GATEWAY');

export interface PayoutSendRequest {
  idempotencyKey: string;
  net: number;
  payoutAccountRef: string;
}

export interface PayoutSendResult {
  ok: boolean;
  gatewayRef?: string;
  failReason?: string;
  retryable?: boolean;
}

export interface PayoutGateway {
  send(req: PayoutSendRequest): Promise<PayoutSendResult>;
}
