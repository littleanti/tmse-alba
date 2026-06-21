import { Injectable, Logger } from '@nestjs/common';
import type { PayoutTriggerPort } from '../ports/payout-trigger.port';

/**
 * StubPayoutTriggerAdapter (03_IMPL §M5.8) — Payout(M6) 전 로그 스텁.
 * verified 도달 시 지급 트리거 요청을 구조화 로그로 남긴다. 멱등키는 M6 책임.
 */
@Injectable()
export class StubPayoutTriggerAdapter implements PayoutTriggerPort {
  private readonly logger = new Logger(StubPayoutTriggerAdapter.name);

  async triggerForCompletion(applicationId: string, proofId: string): Promise<void> {
    this.logger.log(`payout.trigger applicationId=${applicationId} proofId=${proofId}`);
  }
}
