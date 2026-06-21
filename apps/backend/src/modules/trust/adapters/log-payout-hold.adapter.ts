import { Injectable, Logger } from '@nestjs/common';
import type { PayoutHoldPort } from '../ports/payout-hold.port';

/**
 * LogPayoutHoldAdapter (03_IMPL §M7.7) — 지급 보류(M6 연동) 전 로그 스텁.
 * payout_failed 신호의 auto_action='hold_payout' 집행을 구조화 로그로 남긴다. M6 연동 시 교체.
 */
@Injectable()
export class LogPayoutHoldAdapter implements PayoutHoldPort {
  private readonly logger = new Logger(LogPayoutHoldAdapter.name);

  async hold(jobId: string | null, userId: string, reason: string): Promise<void> {
    this.logger.log(`payout.hold jobId=${jobId ?? '-'} userId=${userId} reason=${reason}`);
  }
}
