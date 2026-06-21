import { Injectable, Logger } from '@nestjs/common';
import type { EventBusPort } from '../ports/event-bus.port';
import type { MatchEvent } from '../enums/match.enums';

/**
 * LogEventBusAdapter (03_IMPL §M4.9) — 실제 메시지 버스 전 로그 Mock.
 * 발행된 도메인 이벤트를 구조화 로그로 남긴다. 발행 지점은 M4 가 고정하고,
 * M5(통근계획 구독)/M7(신뢰 갱신 구독)에서 실제 버스 어댑터로 교체한다.
 */
@Injectable()
export class LogEventBusAdapter implements EventBusPort {
  private readonly logger = new Logger(LogEventBusAdapter.name);

  async publish(event: MatchEvent, payload: Record<string, unknown>): Promise<void> {
    this.logger.log(`event=${event} payload=${JSON.stringify(payload)}`);
  }
}
