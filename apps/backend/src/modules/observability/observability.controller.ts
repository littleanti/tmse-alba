import { Controller, Get, Query } from '@nestjs/common';
import { Roles } from '../../common/decorators/roles.decorator';
import { MetricsService } from './metrics.service';

/**
 * ObservabilityController (03_IMPL §M9.4.4) — GET /v3/observability/metrics.
 * 자동화율/지급률/노쇼율 + 재시도 백로그 스냅샷. AgencyAdmin 전용.
 */
@Controller('v3/observability')
@Roles('agency_admin', 'system')
export class ObservabilityController {
  constructor(private readonly metrics: MetricsService) {}

  @Get('metrics')
  metricsSnapshot(@Query('window') window?: string) {
    return this.metrics.snapshot(window ?? '24h');
  }
}
