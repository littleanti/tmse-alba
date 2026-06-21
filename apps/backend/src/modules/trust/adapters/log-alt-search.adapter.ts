import { Injectable, Logger } from '@nestjs/common';
import type { AltSearchPort } from '../ports/alt-search.port';

/**
 * LogAltSearchAdapter (03_IMPL §M7.7) — 대체 후보 탐색(M5/M4 연동) 전 로그 스텁.
 * mobility 신호의 auto_action='trigger_alt_search' 집행을 구조화 로그로 남긴다. M5 연동 시 교체.
 */
@Injectable()
export class LogAltSearchAdapter implements AltSearchPort {
  private readonly logger = new Logger(LogAltSearchAdapter.name);

  async searchAlternates(jobId: string | null, userId: string, reason: string): Promise<void> {
    this.logger.log(`alt_search jobId=${jobId ?? '-'} userId=${userId} reason=${reason}`);
  }
}
