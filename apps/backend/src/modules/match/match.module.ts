import { Module } from '@nestjs/common';
import { JobModule } from '../job/job.module';
import { MatchController } from './match.controller';
import { ApplicationController } from './application.controller';
import { MatchService } from './match.service';
import { ApplicationService } from './application.service';
import { RecommendationsService } from './recommendations.service';
import { CandidateRepository } from './candidate.repository';
import { HardFilterService } from './scoring/hard-filter.service';
import { ScoringService } from './scoring/scoring.service';
import { TRUST_PORT } from './ports/trust.port';
import { WELFARE_PORT } from './ports/welfare.port';
import { MOBILITY_ESTIMATE_PORT } from './ports/mobility-estimate.port';
import { NOTIFICATION_PORT } from './ports/notification.port';
import { EVENT_BUS_PORT } from './ports/event-bus.port';
import { StubTrustAdapter } from './adapters/stub-trust.adapter';
import { StubWelfareAdapter } from './adapters/stub-welfare.adapter';
import { SimpleMobilityEstimateAdapter } from './adapters/simple-mobility-estimate.adapter';
import { LogNotificationAdapter } from './adapters/log-notification.adapter';
import { InProcessEventBusAdapter } from './adapters/in-process-event-bus.adapter';

/**
 * MatchModule — Match (M4, 03_IMPL §M4.5).
 *
 * 외부/타 모듈 의존성은 전부 Port + DI 토큰 뒤로 주입(00_BUILD_CONTEXT §4):
 * - TRUST_PORT → StubTrustAdapter (M7 교체)
 * - WELFARE_PORT → StubWelfareAdapter (M6 교체)
 * - MOBILITY_ESTIMATE_PORT → SimpleMobilityEstimateAdapter (M5 정밀화)
 * - NOTIFICATION_PORT → LogNotificationAdapter (M5/M7 FCM)
 * - EVENT_BUS_PORT → LogEventBusAdapter (M5 통근계획·M7 신뢰 구독)
 *
 * JobModule 을 import 해 JobService.transition() 으로 정원 충족 시 Job.status=filled 를 위임한다.
 * PrismaService(글로벌)·AuditService(@Global)는 그대로 주입받는다.
 */
@Module({
  imports: [JobModule],
  controllers: [MatchController, ApplicationController],
  providers: [
    MatchService,
    ApplicationService,
    RecommendationsService,
    CandidateRepository,
    HardFilterService,
    ScoringService,
    { provide: TRUST_PORT, useClass: StubTrustAdapter },
    { provide: WELFARE_PORT, useClass: StubWelfareAdapter },
    { provide: MOBILITY_ESTIMATE_PORT, useClass: SimpleMobilityEstimateAdapter },
    { provide: NOTIFICATION_PORT, useClass: LogNotificationAdapter },
    { provide: EVENT_BUS_PORT, useClass: InProcessEventBusAdapter },
  ],
  exports: [MatchService, ApplicationService],
})
export class MatchModule {}
