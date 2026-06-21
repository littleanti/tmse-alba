import { Global, Module } from '@nestjs/common';
import { AutomationController } from './automation.controller';
import { AutomationFailureService } from './automation-failure.service';
import { AutomationFailureRepository } from './automation-failure.repository';
import { AlertDispatcherService } from './alert-dispatcher.service';
import { FailureInjector } from './failure-injector';
import { RETRY_QUEUE_PORT } from './ports/retry-queue.port';
import { InMemoryRetryQueueAdapter } from './adapters/in-memory-retry-queue.adapter';

/**
 * AutomationModule (03_IMPL §M9.5~§M9.7) — 자동화 실패 분류·재시도·알림.
 *
 * @Global 로 AutomationFailureService/FailureInjector 를 노출해 도메인 모듈(payout 등)이
 * 실패 발생 시 capture 를 호출할 수 있게 한다. 재시도 큐는 Port 뒤 인메모리(BullMQ 의미 모사).
 * 알림 채널/지표 익스포터는 ObservabilityModule(@Global)이 제공한다.
 */
@Global()
@Module({
  controllers: [AutomationController],
  providers: [
    AutomationFailureService,
    AutomationFailureRepository,
    AlertDispatcherService,
    FailureInjector,
    { provide: RETRY_QUEUE_PORT, useClass: InMemoryRetryQueueAdapter },
  ],
  exports: [AutomationFailureService, AutomationFailureRepository, AlertDispatcherService, FailureInjector],
})
export class AutomationModule {}
