import {
  Controller,
  ForbiddenException,
  Get,
  Param,
  Query,
  UnauthorizedException,
} from '@nestjs/common';
import { Roles } from '../../../common/decorators/roles.decorator';
import {
  CurrentUser,
  type AuthUser,
} from '../../../common/decorators/current-user.decorator';
import { DashboardService } from '../services/dashboard.service';
import { OverviewQueryDto } from '../dto/overview-query.dto';
import { RiskSignalQueryDto } from '../dto/risk-signal-query.dto';

/**
 * DashboardController (03_IMPL §M8.4) — 기관 관제 read 엔드포인트.
 *
 * RBAC: agency_admin 전용(+system 내부). 기관 스코프는 JWT 의 agencyId 로 강제하며,
 * 다른 기관 데이터 접근은 차단한다(타기관 사업 404). agencyId 미보유 토큰은 403.
 */
@Controller('dashboard')
@Roles('agency_admin', 'system')
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}

  @Get('overview')
  async overview(
    @CurrentUser() user: AuthUser | undefined,
    @Query() query: OverviewQueryDto,
  ) {
    const agencyId = requireAgency(user);
    const date = query.period === 'day' ? query.date : undefined;
    return this.dashboard.overview(agencyId, date);
  }

  @Get('programs/:id')
  async program(
    @CurrentUser() user: AuthUser | undefined,
    @Param('id') id: string,
  ) {
    const agencyId = requireAgency(user);
    return this.dashboard.program(agencyId, id);
  }

  @Get('risk-signals')
  async riskSignals(
    @CurrentUser() user: AuthUser | undefined,
    @Query() query: RiskSignalQueryDto,
  ) {
    const agencyId = requireAgency(user);
    return this.dashboard.riskSignals(agencyId, {
      severity: query.severity,
      type: query.type,
      programId: query.programId,
      page: query.page,
      size: query.size,
    });
  }
}

/** 기관 스코프 강제: 미인증 401, agencyId 미보유 403. */
export function requireAgency(user: AuthUser | undefined): string {
  if (!user) throw new UnauthorizedException();
  // system 역할은 내부 호출이나, 기관 스코프가 필요한 조회는 agencyId 가 있어야 한다.
  if (!user.agencyId) {
    throw new ForbiddenException('agency scope required');
  }
  return user.agencyId;
}
