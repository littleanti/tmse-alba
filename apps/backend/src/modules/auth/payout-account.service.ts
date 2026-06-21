import {
  BadGatewayException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import {
  PAYOUT_TOKENIZER,
  type PayoutTokenizeInput,
  type PayoutTokenizer,
} from './ports/payout-tokenizer.port';

export interface RegisterPayoutResult {
  registered: true;
  accountRefMasked: string;
  tokenRef: string;
}

@Injectable()
export class PayoutAccountService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    @Inject(PAYOUT_TOKENIZER) private readonly tokenizer: PayoutTokenizer,
  ) {}

  /**
   * PUT /v3/me/payout-account (03_IMPL §M1.6.4).
   * 계좌 원문 → 토큰화. tokenRef 만 저장하고 원문(accountNo/holderName)은 저장하지 않는다.
   */
  async register(userId: string, input: PayoutTokenizeInput): Promise<RegisterPayoutResult> {
    let result: { tokenRef: string; maskedTail: string };
    try {
      result = await this.tokenizer.tokenize(input);
    } catch (err) {
      // 토큰화 PG 오류 → 502
      throw new BadGatewayException(
        `tokenizer failed: ${err instanceof Error ? err.message : 'unknown'}`,
      );
    }

    // senior_profile 이 없으면(프로필 미생성) 생성하며 ref 만 저장.
    const exists = await this.prisma.seniorProfile.findUnique({ where: { userId } });
    if (!exists) {
      // user 존재 검증(없으면 404)
      const user = await this.prisma.user.findUnique({ where: { id: userId } });
      if (!user) throw new NotFoundException('user not found');
      await this.prisma.seniorProfile.create({
        data: { userId, payoutAccountRef: result.tokenRef },
      });
    } else {
      await this.prisma.seniorProfile.update({
        where: { userId },
        data: { payoutAccountRef: result.tokenRef },
      });
    }

    // 감사 payload 에 원문 없음(maskedTail 만).
    await this.audit.record(
      'me.payout_account.registered',
      'user',
      userId,
      { maskedTail: result.maskedTail },
      userId,
    );

    return {
      registered: true,
      accountRefMasked: `****${result.maskedTail}`,
      tokenRef: result.tokenRef,
    };
  }
}
