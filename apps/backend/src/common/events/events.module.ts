import { Global, Module } from '@nestjs/common';
import { InProcessEventBus } from './in-process-event-bus';

/**
 * EventsModule — 단일 프로세스 도메인 이벤트 버스(@Global).
 * 발행자(M4 Match)·구독자(M5 Mobility)가 동일 싱글턴을 공유하도록 글로벌로 등록한다.
 * 실 메시지 버스 도입 시 본 모듈의 InProcessEventBus 구현만 교체한다.
 */
@Global()
@Module({
  providers: [InProcessEventBus],
  exports: [InProcessEventBus],
})
export class EventsModule {}
