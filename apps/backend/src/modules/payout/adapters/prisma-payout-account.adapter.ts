import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../common/prisma/prisma.service';
import { type PayoutAccountPort } from '../ports/payout-account.port';

/**
 * PrismaPayoutAccountAdapter (03_IMPL §M6.5) — 시니어 지급계좌 토큰 조회.
 * SeniorProfile.payout_account_ref(M1 토큰 참조)를 반환한다. 원문 계좌번호는 비저장.
 * 미등록이면 게이트웨이 호출 시 placeholder 토큰을 쓰지 않도록 null 을 반환한다.
 */
@Injectable()
export class PrismaPayoutAccountAdapter implements PayoutAccountPort {
  constructor(private readonly prisma: PrismaService) {}

  async tokenFor(seniorId: string): Promise<string | null> {
    const profile = (await this.prisma.seniorProfile.findUnique({
      where: { userId: seniorId },
    })) as unknown as { payoutAccountRef: string | null } | null;
    return profile?.payoutAccountRef ?? null;
  }
}
