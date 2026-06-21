import { Injectable } from '@nestjs/common';
import type { EventBusPort } from '../ports/event-bus.port';
import type { MatchEvent } from '../enums/match.enums';
import { InProcessEventBus } from '../../../common/events/in-process-event-bus';

/**
 * InProcessEventBusAdapter (03_IMPL §M4.5/§M5.2) — M4 발행 지점을 공유 인프로세스 버스에 연결.
 * LogEventBusAdapter(로그 전용)를 대체해, application.confirmed 가 같은 프로세스의
 * M5 구독자(MobilityPlan 생성 훅)에 전달되게 한다. 발행 지점/시그니처는 M4 가 고정한다.
 */
@Injectable()
export class InProcessEventBusAdapter implements EventBusPort {
  constructor(private readonly bus: InProcessEventBus) {}

  async publish(event: MatchEvent, payload: Record<string, unknown>): Promise<void> {
    await this.bus.publish(event, payload);
  }
}
