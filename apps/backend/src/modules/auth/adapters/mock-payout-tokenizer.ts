import { Injectable } from '@nestjs/common';
import { createHash, randomUUID } from 'crypto';
import type {
  PayoutTokenizer,
  PayoutTokenizeInput,
  PayoutTokenizeResult,
} from '../ports/payout-tokenizer.port';

/**
 * MockPayoutTokenizer (03_IMPL §M1.8).
 * 임의 tokenRef 를 발급한다. 원문 계좌번호는 토큰 발급 후 즉시 폐기되며 반환·저장하지 않는다.
 * 실연동(PG/뱅킹 토큰) 시 동일 인터페이스로 어댑터 교체.
 */
@Injectable()
export class MockPayoutTokenizer implements PayoutTokenizer {
  async tokenize(input: PayoutTokenizeInput): Promise<PayoutTokenizeResult> {
    const digits = input.accountNo.replace(/[^\d]/g, '');
    const maskedTail = digits.slice(-4).padStart(4, '*');
    // 결정적이지 않은 토큰(원문 역추적 불가). 해시는 충돌 회피용 prefix 로만 사용.
    const prefix = createHash('sha256')
      .update(input.bankCode + ':' + digits)
      .digest('hex')
      .slice(0, 8);
    const tokenRef = `pa_tok_${prefix}${randomUUID().replace(/-/g, '').slice(0, 16)}`;
    return { tokenRef, maskedTail };
  }
}
