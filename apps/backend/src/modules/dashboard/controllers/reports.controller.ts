import {
  BadRequestException,
  Controller,
  Get,
  NotFoundException,
  Query,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import type { Response } from 'express';
import { Roles } from '../../../common/decorators/roles.decorator';
import {
  CurrentUser,
  type AuthUser,
} from '../../../common/decorators/current-user.decorator';
import { ReportBuilderService } from '../services/report-builder.service';
import { ReportExportService } from '../services/report-export.service';
import { DashboardService } from '../services/dashboard.service';
import { MonthlyReportQueryDto } from '../dto/monthly-report-query.dto';
import { ExportQueryDto } from '../dto/export-query.dto';
import { requireAgency } from './dashboard.controller';
import type { MonthlyReport } from '../domain/report';

/**
 * ReportsController (03_IMPL §M8.4.4/§M8.4.5) — 월간/분기 보고서 + CSV/PDF export.
 *
 * RBAC: agency_admin 전용. 기관 스코프: 대상 사업이 본인 기관 소유인지 검증(타기관 403/404).
 * export: 본문 스트리밍(attachment) + 서명 URL 동시 제공(202 형태 호환).
 */
@Controller('reports')
@Roles('agency_admin', 'system')
export class ReportsController {
  constructor(
    private readonly builder: ReportBuilderService,
    private readonly exporter: ReportExportService,
    private readonly dashboard: DashboardService,
  ) {}

  @Get('monthly')
  async monthly(
    @CurrentUser() user: AuthUser | undefined,
    @Query() query: MonthlyReportQueryDto,
  ) {
    const agencyId = requireAgency(user);
    await this.dashboard.assertProgramScope(agencyId, query.programId);
    const report = await this.resolveReport(query);
    return report;
  }

  @Get('export')
  async export(
    @CurrentUser() user: AuthUser | undefined,
    @Query() query: ExportQueryDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    const agencyId = requireAgency(user);
    if (!user) throw new UnauthorizedException();

    const report = await this.resolveExportReport(agencyId, query);

    const result = await this.exporter.export(report, query.format, user.id);

    res.setHeader('Content-Type', result.contentType);
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${report.reportId}.${query.format}"`,
    );
    res.setHeader('X-Download-Url', result.downloadUrl);
    res.setHeader('X-Expires-At', result.expiresAt);
    return result.body;
  }

  /** monthly 엔드포인트용: month 또는 quarter 로 리포트 생성. */
  private async resolveReport(query: MonthlyReportQueryDto): Promise<MonthlyReport> {
    let report: MonthlyReport | null;
    if (query.quarter != null) {
      report = await this.builder.buildQuarterly(query.programId, query.year, query.quarter);
    } else if (query.month != null) {
      report = await this.builder.buildMonthly(query.programId, query.year, query.month);
    } else {
      throw new BadRequestException('month or quarter required');
    }
    if (!report) throw new NotFoundException('report data not found');
    return report;
  }

  /** export 엔드포인트용: reportId 직접 또는 programId+기간 조합. 기관 스코프 검증. */
  private async resolveExportReport(
    agencyId: string,
    query: ExportQueryDto,
  ): Promise<MonthlyReport> {
    let report: MonthlyReport | null;
    if (query.reportId) {
      report = await this.builder.buildByReportId(query.reportId);
      if (!report) throw new NotFoundException('reportId not found');
      await this.dashboard.assertProgramScope(agencyId, report.program.id);
      return report;
    }
    if (!query.programId || query.year == null) {
      throw new BadRequestException('reportId or (programId, year, month|quarter) required');
    }
    await this.dashboard.assertProgramScope(agencyId, query.programId);
    if (query.quarter != null) {
      report = await this.builder.buildQuarterly(query.programId, query.year, query.quarter);
    } else if (query.month != null) {
      report = await this.builder.buildMonthly(query.programId, query.year, query.month);
    } else {
      throw new BadRequestException('month or quarter required');
    }
    if (!report) throw new NotFoundException('report data not found');
    return report;
  }
}
