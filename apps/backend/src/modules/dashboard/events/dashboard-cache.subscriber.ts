import { Inject, Injectable, OnModuleInit, Logger } from '@nestjs/common';
import { InProcessEventBus } from '../../../common/events/in-process-event-bus';
import { MetricCacheService } from '../services/metric-cache.service';
import {
  METRIC_SOURCE_PORT,
  type MetricSourcePort,
} from '../ports/metric-source.port';

/**
 * DashboardCacheSubscriber (03_IMPL §M8.5.4) — 이벤트 기반 핫 캐시 무효화.
 *
 * 즉시성 이벤트(Payout.failed/paid, RiskSignal severity=block) 수신 시 해당 (agency, program)
 * 캐시 키를 삭제 → 다음 조회 시 동기 재산출(미스 폴백). 발행 지점은 M6/M7 이 소유하며,
 * 본 구독자는 페이로드의 식별자로 영향 기관/사업을 해석해 무효화만 한다.
 *
 * 이벤트 페이로드가 agencyId/programId 를 직접 담지 않을 수 있으므로, 가능한 식별자
 * (programId, jobId)로 MetricSourcePort 를 통해 기관/사업을 해석한다. 해석 불가 시
 * 전체 무효화는 비용이 크므로 로그만 남기고 다음 배치 롤업에 맡긴다.
 */
@Injectable()
export class DashboardCacheSubscriber implements OnModuleInit {
  private readonly logger = new Logger(DashboardCacheSubscriber.name);

  constructor(
    private readonly bus: InProcessEventBus,
    private readonly cache: MetricCacheService,
    @Inject(METRIC_SOURCE_PORT) private readonly source: MetricSourcePort,
  ) {}

  onModuleInit(): void {
    this.bus.subscribe('payout.failed', (p) => this.handle(p));
    this.bus.subscribe('payout.paid', (p) => this.handle(p));
    this.bus.subscribe('risk.signal.block', (p) => this.handle(p));
    // M7 위험 신호 발행 이름 호환(있으면 함께 구독).
    this.bus.subscribe('risk_signal.created', (p) => this.handleRisk(p));
  }

  private async handle(payload: Record<string, unknown>): Promise<void> {
    const programId = (payload.programId as string | undefined) ?? null;
    let agencyId = (payload.agencyId as string | undefined) ?? null;

    if (!agencyId && programId) {
      const prog = await this.source.getProgram(programId);
      agencyId = prog?.agencyId ?? null;
    }
    if (!agencyId) {
      this.logger.debug('cache 무효화 스킵(기관 미해석) — 다음 배치 롤업이 보정');
      return;
    }
    await this.cache.invalidate(agencyId, programId);
  }

  /** RiskSignal 생성 이벤트는 severity=block 일 때만 무효화. */
  private async handleRisk(payload: Record<string, unknown>): Promise<void> {
    if (payload.severity !== 'block') return;
    await this.handle(payload);
  }
}
