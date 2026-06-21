import { Injectable, Logger } from '@nestjs/common';
import type { MatchFallbackPort } from '../ports/match-fallback.port';

/**
 * StubMatchFallbackAdapter (03_IMPL §M5.8) — Match 재탐색 전 로그 스텁.
 * 미탑승/지연 시 대체 후보 탐색 요청을 구조화 로그로 남긴다. M4/M7 에서 실구현 주입 교체.
 */
@Injectable()
export class StubMatchFallbackAdapter implements MatchFallbackPort {
  private readonly logger = new Logger(StubMatchFallbackAdapter.name);

  async searchAlternates(applicationId: string, reason: 'no_boarding' | 'delay'): Promise<void> {
    this.logger.log(`match.fallback applicationId=${applicationId} reason=${reason}`);
  }
}
