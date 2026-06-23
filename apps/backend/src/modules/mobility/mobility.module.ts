import { Module, OnModuleInit } from '@nestjs/common';
import { AttendanceModule } from '../attendance/attendance.module';
import { MobilityController } from './mobility.controller';
import { MobilityService } from './mobility.service';
import { MobilityRepository, BoardingRepository } from './mobility.repository';
import { BoardingTokenService } from './boarding-token.service';
import { MATCH_FALLBACK_PORT } from './ports/match-fallback.port';
import { StubMatchFallbackAdapter } from './adapters/stub-match-fallback.adapter';
import { InProcessEventBus } from '../../common/events/in-process-event-bus';

/**
 * MobilityModule — Mobility (M5, 03_IMPL §M5.5).
 *
 * 소유: 통근 계획 생성/조회·탑승 토큰·탑승/도착 전이·미탑승 타임아웃.
 * - application.confirmed (M4 발행) → InProcessEventBus 구독 → MobilityPlan(planned) 생성.
 * - MATCH_FALLBACK_PORT → StubMatchFallbackAdapter (M4/M7 교체).
 * - 검증 설정/RiskSignal/Notification 은 AttendanceModule 에서 주입 재사용(중복 방지).
 * Job 좌표/시간은 PrismaService(글로벌)로 직접 참조한다.
 */
@Module({
  imports: [AttendanceModule],
  controllers: [MobilityController],
  providers: [
    MobilityService,
    MobilityRepository,
    BoardingRepository,
    BoardingTokenService,
    { provide: MATCH_FALLBACK_PORT, useClass: StubMatchFallbackAdapter },
  ],
  exports: [MobilityService, BoardingTokenService],
})
export class MobilityModule implements OnModuleInit {
  constructor(
    private readonly bus: InProcessEventBus,
    private readonly mobility: MobilityService,
  ) {}

  /** M4 application.confirmed → MobilityPlan(planned) 생성 훅(03_IMPL §M5.2). */
  onModuleInit(): void {
    this.bus.subscribe('application.confirmed', async (payload) => {
      const applicationId = payload['applicationId'];
      if (typeof applicationId === 'string') {
        await this.mobility.createPlanForConfirmed(applicationId);
      }
    });
  }
}
