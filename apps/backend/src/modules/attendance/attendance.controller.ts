import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  UnauthorizedException,
} from '@nestjs/common';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser, type AuthUser } from '../../common/decorators/current-user.decorator';
import { AttendanceService } from './attendance.service';
import { CreateAttendanceEventDto } from './dto/create-attendance-event.dto';
import { CompletionConfirmDto } from './dto/completion-confirm.dto';

/**
 * 출근 컨트롤러 (03_IMPL §M5.4.3/§M5.4.4/§M5.4.5).
 * POST attendance-events: senior(qr/nfc/gps 본인)·system.
 * POST completion-confirm: employer(공고 소유자).
 * GET completion-proof: senior(본인)·employer(공고)·agency_admin·system.
 */
@Controller()
export class AttendanceController {
  constructor(private readonly attendance: AttendanceService) {}

  /** POST /v3/attendance-events — 출근/퇴근 기록(201). */
  @Post('attendance-events')
  @HttpCode(201)
  @Roles('senior', 'system')
  async record(
    @CurrentUser() user: AuthUser | undefined,
    @Body() dto: CreateAttendanceEventDto,
  ) {
    if (!user) throw new UnauthorizedException();
    return this.attendance.recordAttendance(user, {
      applicationId: dto.applicationId,
      type: dto.type,
      method: dto.method,
      siteToken: dto.siteToken,
      geo: dto.geo,
      clientEventTime: dto.clientEventTime,
    });
  }

  /** POST /v3/applications/{id}/completion-confirm — 구인자 전자확인(200, 멱등). */
  @Post('applications/:id/completion-confirm')
  @HttpCode(200)
  @Roles('employer')
  async confirm(
    @CurrentUser() user: AuthUser | undefined,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: CompletionConfirmDto,
  ) {
    if (!user) throw new UnauthorizedException();
    return this.attendance.completionConfirm(user, id, dto.confirmed, dto.note, dto.clientEventTime);
  }

  /** GET /v3/applications/{id}/completion-proof — 검증 증빙 조회. */
  @Get('applications/:id/completion-proof')
  @Roles('senior', 'employer', 'agency_admin', 'system')
  async proof(
    @CurrentUser() user: AuthUser | undefined,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    if (!user) throw new UnauthorizedException();
    return this.attendance.getProof(user, id);
  }
}
