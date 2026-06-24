import { Module } from '@nestjs/common';
import { JobModule } from '../job/job.module';
import { TrustModule } from '../trust/trust.module';
import { MatchController } from './match.controller';
import { ApplicationController } from './application.controller';
import { ScheduleController } from './schedule.controller';
import { MatchService } from './match.service';
import { ApplicationService } from './application.service';
import { ScheduleService } from './schedule.service';
import { RecommendationsService } from './recommendations.service';
import { WorkersService } from './workers.service';
import { CandidateRepository } from './candidate.repository';
import { HardFilterService } from './scoring/hard-filter.service';
import { ScoringService } from './scoring/scoring.service';
import { TRUST_PORT } from './ports/trust.port';
import { WELFARE_PORT } from './ports/welfare.port';
import { MOBILITY_ESTIMATE_PORT } from './ports/mobility-estimate.port';
import { NOTIFICATION_PORT } from './ports/notification.port';
import { EVENT_BUS_PORT } from './ports/event-bus.port';
import { SimpleMobilityEstimateAdapter } from './adapters/simple-mobility-estimate.adapter';
import { LogNotificationAdapter } from './adapters/log-notification.adapter';
import { InProcessEventBusAdapter } from './adapters/in-process-event-bus.adapter';
import { TrustPortImpl } from '../trust/adapters/trust.port.impl';
import { WelfarePortImpl } from '../trust/adapters/welfare.port.impl';

/**
 * MatchModule — Match (M4, 03_IMPL §M4.5).
 *
 * 외부/타 모듈 의존성은 전부 Port + DI 토큰 뒤로 주입(00_BUILD_CONTEXT §4):
 * - TRUST_PORT → TrustPortImpl (M7 실구현 교체, TrustModule 제공)
 * - WELFARE_PORT → WelfarePortImpl (M7 실구현 교체: M6 복지 + M7 안전/위험 결합)
 * - MOBILITY_ESTIMATE_PORT → SimpleMobilityEstimateAdapter (M5 정밀화)
 * - NOTIFICATION_PORT → LogNotificationAdapter (M5/M7 FCM)
 * - EVENT_BUS_PORT → InProcessEventBusAdapter (M5 통근계획·M7 신뢰 구독)
 *
 * M7 에서 스텁(StubTrustAdapter/StubWelfareAdapter)을 실구현으로 교체했다. HardFilterService/
 * ScoringService 의 본문은 수정하지 않고 어댑터 바인딩만 useExisting 으로 교체한다(03_IMPL §M7.5.4).
 * JobModule 을 import 해 정원 충족 시 Job.status=filled 위임. TrustModule 의 실구현을 useExisting.
 */
@Module({
  imports: [JobModule, TrustModule],
  controllers: [MatchController, ApplicationController, ScheduleController],
  providers: [
    MatchService,
    ApplicationService,
    ScheduleService,
    RecommendationsService,
    WorkersService,
    CandidateRepository,
    HardFilterService,
    ScoringService,
    { provide: TRUST_PORT, useExisting: TrustPortImpl },
    { provide: WELFARE_PORT, useExisting: WelfarePortImpl },
    { provide: MOBILITY_ESTIMATE_PORT, useClass: SimpleMobilityEstimateAdapter },
    { provide: NOTIFICATION_PORT, useClass: LogNotificationAdapter },
    { provide: EVENT_BUS_PORT, useClass: InProcessEventBusAdapter },
  ],
  exports: [MatchService, ApplicationService],
})
export class MatchModule {}
