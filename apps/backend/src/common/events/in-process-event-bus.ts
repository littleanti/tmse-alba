import { Injectable, Logger } from '@nestjs/common';

/**
 * InProcessEventBus — 단일 프로세스 내 도메인 이벤트 발행/구독(M4→M5 연결).
 *
 * M4 EventBusPort.publish 의미를 그대로 구현하면서, 구독(subscribe)을 추가해
 * application.confirmed → MobilityPlan 생성 훅(M5)을 같은 프로세스에서 연결한다.
 * 실 운영은 메시지 버스 어댑터로 교체하되 발행 지점(M4)·구독 지점(M5)은 고정된다
 * (03_IMPL §M4.5 "발행 지점은 본 마일스톤이 고정").
 *
 * 핸들러 예외는 흡수(경고 로그)해 한 구독자의 실패가 발행자/타 구독자를 깨지 않게 한다.
 */
@Injectable()
export class InProcessEventBus {
  private readonly logger = new Logger(InProcessEventBus.name);
  private readonly handlers = new Map<
    string,
    Array<(payload: Record<string, unknown>) => Promise<void> | void>
  >();

  async publish(event: string, payload: Record<string, unknown>): Promise<void> {
    this.logger.log(`event=${event} payload=${JSON.stringify(payload)}`);
    const subs = this.handlers.get(event) ?? [];
    for (const handler of subs) {
      try {
        await handler(payload);
      } catch (err) {
        this.logger.warn(
          `event handler 실패(흡수): ${event} — ${
            err instanceof Error ? err.message : String(err)
          }`,
        );
      }
    }
  }

  subscribe(
    event: string,
    handler: (payload: Record<string, unknown>) => Promise<void> | void,
  ): void {
    const list = this.handlers.get(event) ?? [];
    list.push(handler);
    this.handlers.set(event, list);
  }
}
