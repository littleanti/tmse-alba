import {
  Body,
  Controller,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import type { Response } from 'express';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser, type AuthUser } from '../../common/decorators/current-user.decorator';
import { ApplicationService } from './application.service';
import { ApplyDto } from './dto/apply.dto';
import { ConfirmDto } from './dto/confirm.dto';
import { CancelApplicationDto } from './dto/cancel.dto';

/**
 * 신청·확정 컨트롤러 (03_IMPL §M4.4.2/§M4.4.3).
 * apply: senior(본인). confirm: system(자동)/agency_admin(수동) — 시니어 직접 호출 불가(403, T15).
 */
@Controller()
export class ApplicationController {
  constructor(private readonly applications: ApplicationService) {}

  /** POST /v3/jobs/{id}/apply — 후보 수락·신청. 신규=201, 멱등=200. */
  @Post('jobs/:id/apply')
  @Roles('senior')
  async apply(
    @CurrentUser() user: AuthUser | undefined,
    @Param('id', new ParseUUIDPipe()) jobId: string,
    @Body() dto: ApplyDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    if (!user) throw new UnauthorizedException();
    const result = await this.applications.apply(user.id, jobId, dto.recommendation_id);
    res.status(result.idempotent ? 200 : 201);
    return {
      application_id: result.application_id,
      status: result.status,
      job_id: result.job_id,
      applied_at: result.applied_at,
    };
  }

  /** POST /v3/applications/{id}/confirm — 자동 확정 전환. system/agency_admin 만(시니어 403). */
  @Post('applications/:id/confirm')
  @HttpCode(200)
  @Roles('system', 'agency_admin')
  async confirm(
    @CurrentUser() user: AuthUser | undefined,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: ConfirmDto,
  ) {
    if (!user) throw new UnauthorizedException();
    return this.applications.confirm(user, id, dto.reason);
  }

  /** POST /v3/applications/{id}/cancel — 시니어 본인 신청 취소. 멱등(이미 cancelled)=200. */
  @Post('applications/:id/cancel')
  @HttpCode(200)
  @Roles('senior')
  async cancel(
    @CurrentUser() user: AuthUser | undefined,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: CancelApplicationDto,
  ) {
    if (!user) throw new UnauthorizedException();
    return this.applications.cancel(user, id, dto.reason);
  }
}
