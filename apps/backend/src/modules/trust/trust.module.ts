import { Module } from '@nestjs/common';
import { WelfareModule } from '../welfare/welfare.module';

import { TrustController } from './trust.controller';
import { TrustScoreRepository } from './trust-score.repository';
import { RiskSignalRepository } from './risk-signal.repository';
import { TrustService } from './application/trust.service';
import { RiskService } from './application/risk.service';
import { RiskActionService } from './application/risk-action.service';
import { SafetyService } from './application/safety.service';
import { NoshowPreventionService } from './application/noshow-prevention.service';
import { TrustSubscribers } from './events/trust.subscribers';

import { TrustPortImpl } from './adapters/trust.port.impl';
import { WelfarePortImpl } from './adapters/welfare.port.impl';
import { TrustUpdatePortImpl } from './adapters/trust-update.port.impl';
import { RiskSignalPortImpl } from './adapters/risk-signal.port.impl';

import { NOTIFICATION_PORT } from '../match/ports/notification.port';
import { LogNotificationAdapter } from '../match/adapters/log-notification.adapter';
import { FAMILY_NOTIFY_PORT } from './ports/family-notify.port';
import { InMemoryFamilyNotifyAdapter } from './adapters/in-memory-family-notify.adapter';
import { ALT_SEARCH_PORT } from './ports/alt-search.port';
import { LogAltSearchAdapter } from './adapters/log-alt-search.adapter';
import { PAYOUT_HOLD_PORT } from './ports/payout-hold.port';
import { LogPayoutHoldAdapter } from './adapters/log-payout-hold.adapter';
import { REMINDER_QUEUE_PORT } from './ports/reminder-queue.port';
import { InMemoryReminderQueueAdapter } from './adapters/in-memory-reminder-queue.adapter';

/**
 * TrustModule — Trust/Risk 룰 엔진 (M7, 03_IMPL §M7.4).
 *
 * 소유: trust_score / risk_signal. 신뢰 점수 산출/갱신·위험 신호 생성/집행·노쇼 예방·안전 알림.
 * - 점수식/규칙 매핑은 순수 함수(application/trust-scoring·risk-rules·safety.logic)가 단일 출처.
 * - 외부/타 모듈 의존은 Port + 스텁 어댑터(00_BUILD_CONTEXT §4):
 *   NOTIFICATION_PORT(FCM)·FAMILY_NOTIFY_PORT(가족 채널)·ALT_SEARCH_PORT(M5)·PAYOUT_HOLD_PORT(M6)·
 *   REMINDER_QUEUE_PORT(BullMQ) 모두 로그/in-memory 스텁.
 * - WelfareModule(M6) 를 import 해 WelfarePortImpl 이 M6 복지 평가를 결합한다.
 *
 * M4/M5 스텁 교체용 실구현(TrustPortImpl/WelfarePortImpl/TrustUpdatePortImpl/RiskSignalPortImpl)과
 * 핵심 서비스(TrustService/RiskService/SafetyService/NoshowPreventionService)를 export 해
 * MatchModule·AttendanceModule·MobilityModule 이 useExisting 으로 어댑터만 교체한다(본문 비수정).
 */
@Module({
  imports: [WelfareModule],
  controllers: [TrustController],
  providers: [
    TrustScoreRepository,
    RiskSignalRepository,
    TrustService,
    RiskService,
    RiskActionService,
    SafetyService,
    NoshowPreventionService,
    TrustSubscribers,
    // M4/M5 스텁 교체용 실구현
    TrustPortImpl,
    WelfarePortImpl,
    TrustUpdatePortImpl,
    RiskSignalPortImpl,
    // M7 소유 Port → 스텁 어댑터
    { provide: NOTIFICATION_PORT, useClass: LogNotificationAdapter },
    { provide: FAMILY_NOTIFY_PORT, useClass: InMemoryFamilyNotifyAdapter },
    { provide: ALT_SEARCH_PORT, useClass: LogAltSearchAdapter },
    { provide: PAYOUT_HOLD_PORT, useClass: LogPayoutHoldAdapter },
    { provide: REMINDER_QUEUE_PORT, useClass: InMemoryReminderQueueAdapter },
  ],
  exports: [
    TrustService,
    RiskService,
    SafetyService,
    NoshowPreventionService,
    TrustScoreRepository,
    RiskSignalRepository,
    // 다른 모듈이 useExisting 으로 자신의 Port 토큰에 바인딩할 실구현들
    TrustPortImpl,
    WelfarePortImpl,
    TrustUpdatePortImpl,
    RiskSignalPortImpl,
  ],
})
export class TrustModule {}
