import { Module } from '@nestjs/common';
import { AttendanceController } from './attendance.controller';
import { AttendanceService } from './attendance.service';
import { MobilityConfig } from './verification-config.provider';
import { PAYOUT_TRIGGER_PORT } from './ports/payout-trigger.port';
import { TRUST_UPDATE_PORT } from './ports/trust-update.port';
import { REVERIFY_QUEUE_PORT } from './ports/reverify-queue.port';
import { StubPayoutTriggerAdapter } from './adapters/stub-payout-trigger.adapter';
import { StubTrustUpdateAdapter } from './adapters/stub-trust-update.adapter';
import { InMemoryReverifyQueueAdapter } from './adapters/in-memory-reverify-queue.adapter';
import { RISK_SIGNAL_PORT } from '../mobility/ports/risk-signal.port';
import { LogRiskSignalAdapter } from '../mobility/adapters/log-risk-signal.adapter';
import { NOTIFICATION_PORT } from '../match/ports/notification.port';
import { LogNotificationAdapter } from '../match/adapters/log-notification.adapter';

/**
 * AttendanceModule — Attendance (M5, 03_IMPL §M5.5).
 *
 * 소유: 출근/퇴근 기록·검증 점수·후속 발행. 가중치/임계값/반경/플래그는 MobilityConfig 로 주입
 * (코드 상수 금지, PoC 재조정 가능). 타 모듈/외부 의존은 전부 Port + 스텁 어댑터:
 * - PAYOUT_TRIGGER_PORT → StubPayoutTriggerAdapter (M6 교체)
 * - TRUST_UPDATE_PORT   → StubTrustUpdateAdapter (M7 교체)
 * - REVERIFY_QUEUE_PORT → InMemoryReverifyQueueAdapter (BullMQ 교체)
 * - RISK_SIGNAL_PORT    → LogRiskSignalAdapter (M7 교체)
 * - NOTIFICATION_PORT   → LogNotificationAdapter (FCM 교체)
 *
 * MobilityConfig·RISK_SIGNAL_PORT·NOTIFICATION_PORT 를 export 해 MobilityModule 이 재사용한다
 * (중복 인스턴스 방지).
 */
@Module({
  controllers: [AttendanceController],
  providers: [
    AttendanceService,
    MobilityConfig,
    { provide: PAYOUT_TRIGGER_PORT, useClass: StubPayoutTriggerAdapter },
    { provide: TRUST_UPDATE_PORT, useClass: StubTrustUpdateAdapter },
    { provide: REVERIFY_QUEUE_PORT, useClass: InMemoryReverifyQueueAdapter },
    { provide: RISK_SIGNAL_PORT, useClass: LogRiskSignalAdapter },
    { provide: NOTIFICATION_PORT, useClass: LogNotificationAdapter },
  ],
  exports: [AttendanceService, MobilityConfig, RISK_SIGNAL_PORT, NOTIFICATION_PORT],
})
export class AttendanceModule {}
