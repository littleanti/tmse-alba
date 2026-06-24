import { Controller, Get, UnauthorizedException } from '@nestjs/common';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser, type AuthUser } from '../../common/decorators/current-user.decorator';
import { ScheduleService } from './schedule.service';
import type { ScheduleListView } from './dto/schedule.dto';

/**
 * 시니어 일정 컨트롤러 — 내 일정·신청 현황.
 * GET /v3/me/applications: senior 본인(actor.id)의 활성 신청(applied/confirmed)만.
 */
@Controller()
export class ScheduleController {
  constructor(private readonly schedule: ScheduleService) {}

  /** GET /v3/me/applications — 내 일정·신청 현황(본인 applied/confirmed, workDate asc). */
  @Get('me/applications')
  @Roles('senior')
  async listMine(@CurrentUser() user: AuthUser | undefined): Promise<ScheduleListView> {
    if (!user) throw new UnauthorizedException();
    return this.schedule.listMine(user.id);
  }
}
