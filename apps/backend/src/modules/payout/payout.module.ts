import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { WelfareModule } from '../welfare/welfare.module';
import { PayoutController } from './payout.controller';
import { PayoutService } from './payout.service';
import { PayoutProcessor } from './payout.processor';
import { PayoutRepository } from './payout.repository';
import { PAYOUT_GATEWAY } from './ports/payout-gateway.port';
import { PAYOUT_QUEUE_PORT } from './ports/payout-queue.port';
import { COMPLETION_PROOF_PORT } from './ports/completion-proof.port';
import { PAYOUT_ACCOUNT_PORT } from './ports/payout-account.port';
import { MockPayoutGateway } from './adapters/mock-payout.gateway';
import { InMemoryPayoutQueueAdapter } from './adapters/in-memory-payout-queue.adapter';
import { PrismaCompletionProofAdapter } from './adapters/prisma-completion-proof.adapter';
import { PrismaPayoutAccountAdapter } from './adapters/prisma-payout-account.adapter';
import {
  PAYOUT_QUEUE_CONFIG,
  buildPayoutQueueConfig,
  resolveGatewayMode,
} from './payout-config.provider';
import { NOTIFICATION_PORT } from '../match/ports/notification.port';
import { LogNotificationAdapter } from '../match/adapters/log-notification.adapter';

/**
 * PayoutModule — Payout (M6, 03_IMPL §M6).
 *
 * 소유: 멱등 지급 요청·상태 머신·지급 원장·재시도 큐 워커. 모든 외부 의존은 Port + 어댑터:
 * - PAYOUT_GATEWAY      → MockPayoutGateway (실 PG/은행은 전자금융 규제 게이트 전까지 금지, §M6.7)
 * - PAYOUT_QUEUE_PORT   → InMemoryPayoutQueueAdapter (BullMQ 의미 모사, Redis 없음)
 * - COMPLETION_PROOF_PORT → PrismaCompletionProofAdapter (M5 verified 증빙 조회)
 * - PAYOUT_ACCOUNT_PORT → PrismaPayoutAccountAdapter (M1 지급계좌 토큰)
 * - NOTIFICATION_PORT   → LogNotificationAdapter (held 알림; FCM 교체)
 *
 * WelfareModule 을 import 해 WelfareRuleRepository(룰 단일 출처)를 재사용한다(중복 생성 금지).
 * 세율·금액·비율은 어떤 코드에도 하드코딩하지 않고 WelfareRule 에서만 온다.
 */
@Module({
  imports: [WelfareModule],
  controllers: [PayoutController],
  providers: [
    PayoutService,
    PayoutProcessor,
    PayoutRepository,
    MockPayoutGateway,
    { provide: PAYOUT_GATEWAY, useExisting: MockPayoutGateway },
    { provide: PAYOUT_QUEUE_PORT, useClass: InMemoryPayoutQueueAdapter },
    { provide: COMPLETION_PROOF_PORT, useClass: PrismaCompletionProofAdapter },
    { provide: PAYOUT_ACCOUNT_PORT, useClass: PrismaPayoutAccountAdapter },
    { provide: NOTIFICATION_PORT, useClass: LogNotificationAdapter },
    {
      provide: PAYOUT_QUEUE_CONFIG,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        resolveGatewayMode(config); // 법무 게이트: mock 강제(경고)
        return buildPayoutQueueConfig(config);
      },
    },
  ],
  exports: [PayoutService, PayoutRepository],
})
export class PayoutModule {}
