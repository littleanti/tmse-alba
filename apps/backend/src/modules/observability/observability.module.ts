import { Global, Module } from '@nestjs/common';
import { MetricsService } from './metrics.service';
import { ObservabilityController } from './observability.controller';
import { METRICS_EXPORTER_PORT } from './ports/metrics-exporter.port';
import { ALERT_CHANNEL_PORT } from './ports/alert-channel.port';
import { OtelMetricsExporterAdapter } from './adapters/otel-metrics-exporter.adapter';
import { MockAlertChannelAdapter } from './adapters/mock-alert-channel.adapter';

/**
 * ObservabilityModule (03_IMPL §M9.8/§M9.11) — OTel 지표 + 알림 채널 포트.
 *
 * @Global 로 MetricsService / 두 포트를 노출해 automation·payout 등 타 모듈이 주입한다.
 * 익스포터(OTel)·알림 채널(Mock)은 Port 뒤에서 환경별 교체 가능(§M9.11 실연동 전략).
 */
@Global()
@Module({
  controllers: [ObservabilityController],
  providers: [
    MetricsService,
    { provide: METRICS_EXPORTER_PORT, useClass: OtelMetricsExporterAdapter },
    { provide: ALERT_CHANNEL_PORT, useClass: MockAlertChannelAdapter },
  ],
  exports: [MetricsService, METRICS_EXPORTER_PORT, ALERT_CHANNEL_PORT],
})
export class ObservabilityModule {}
