import { Injectable, Logger } from '@nestjs/common';
import type { TrustUpdatePort } from '../ports/trust-update.port';

/**
 * StubTrustUpdateAdapter (03_IMPL §M5.8) — Trust(M7) 전 로그 스텁.
 * verified 도달 시 신뢰 갱신 요청을 구조화 로그로 남긴다.
 */
@Injectable()
export class StubTrustUpdateAdapter implements TrustUpdatePort {
  private readonly logger = new Logger(StubTrustUpdateAdapter.name);

  async onWorkCompleted(seniorId: string, applicationId: string, score: number): Promise<void> {
    this.logger.log(
      `trust.update seniorId=${seniorId} applicationId=${applicationId} score=${score}`,
    );
  }
}
