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
import { MobilityService } from './mobility.service';
import { CreateBoardingEventDto } from './dto/create-boarding-event.dto';

/**
 * 통근 컨트롤러 (03_IMPL §M5.4.1/§M5.4.2).
 * GET mobility-plan: senior(본인)·agency_admin·system (employer 불가).
 * POST boarding-events: senior(본인)·system.
 */
@Controller()
export class MobilityController {
  constructor(private readonly mobility: MobilityService) {}

  /** GET /v3/applications/{id}/mobility-plan — 픽업 정보 + 탑승 QR 토큰. */
  @Get('applications/:id/mobility-plan')
  @Roles('senior', 'agency_admin', 'system')
  async getPlan(
    @CurrentUser() user: AuthUser | undefined,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    if (!user) throw new UnauthorizedException();
    return this.mobility.getPlan(user, id);
  }

  /** POST /v3/boarding-events — 탑승 토큰 검증 후 BoardingEvent 기록(201). */
  @Post('boarding-events')
  @HttpCode(201)
  @Roles('senior', 'system')
  async board(
    @CurrentUser() user: AuthUser | undefined,
    @Body() dto: CreateBoardingEventDto,
  ) {
    if (!user) throw new UnauthorizedException();
    return this.mobility.recordBoarding(user, {
      boardingToken: dto.boardingToken,
      method: dto.method,
      geo: dto.geo,
      clientEventTime: dto.clientEventTime,
    });
  }
}
