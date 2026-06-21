/**
 * PayoutAccountPort (03_IMPL §M6.5 accountPort) — 시니어 지급계좌 토큰 조회.
 * 원문 계좌번호는 비저장(M1 토큰화 참조). 게이트웨이에는 토큰 참조만 전달한다.
 */
export const PAYOUT_ACCOUNT_PORT = Symbol('PAYOUT_ACCOUNT_PORT');

export interface PayoutAccountPort {
  /** 시니어의 지급계좌 토큰 참조(payout_account_ref). 없으면 null. */
  tokenFor(seniorId: string): Promise<string | null>;
}
