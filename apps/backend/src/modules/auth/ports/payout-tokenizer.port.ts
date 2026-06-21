/**
 * 지급 계좌 토큰화 Port (03_IMPL §M1.5).
 * 계좌 원문(은행코드/계좌/예금주) → 토큰 참조. 원문은 절대 저장하지 않는다(TRD §9.1).
 * MVP: MockPayoutTokenizer. 실연동은 전자금융 검토·PG 계약 후 어댑터 교체.
 */
export interface PayoutTokenizeInput {
  bankCode: string;
  accountNo: string;
  holderName: string;
}

export interface PayoutTokenizeResult {
  /** 토큰 참조(원문 대체). 이 값만 DB 에 저장한다. */
  tokenRef: string;
  /** 마스킹 표기용 계좌 끝 4자리. */
  maskedTail: string;
}

export interface PayoutTokenizer {
  tokenize(input: PayoutTokenizeInput): Promise<PayoutTokenizeResult>;
}

export const PAYOUT_TOKENIZER = Symbol('PAYOUT_TOKENIZER');
