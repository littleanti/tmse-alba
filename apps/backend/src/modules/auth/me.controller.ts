import { Body, Controller, Get, Put, UnauthorizedException } from '@nestjs/common';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser, type AuthUser } from '../../common/decorators/current-user.decorator';
import { ProfileService } from './profile.service';
import { PayoutAccountService } from './payout-account.service';
import { UpdateSeniorProfileDto } from './dto/update-senior-profile.dto';
import { UpdateEmployerProfileDto } from './dto/update-employer-profile.dto';
import { UpdatePayoutAccountDto } from './dto/update-payout-account.dto';

/**
 * /v3/me 컨트롤러 (03_IMPL §M1.4.3~4.5).
 * 본인 스코프: 항상 req.user.sub(CurrentUser.id) 기준. 타인 user_id 지정 불가.
 */
@Controller('me')
export class MeController {
  constructor(
    private readonly profile: ProfileService,
    private readonly payout: PayoutAccountService,
  ) {}

  /** GET /v3/me — senior/employer/agency_admin 본인. */
  @Get()
  @Roles('senior', 'employer', 'agency_admin')
  async getMe(@CurrentUser() user: AuthUser | undefined) {
    if (!user) throw new UnauthorizedException();
    return this.profile.getMe(user.id);
  }

  /** PUT /v3/me/senior-profile — senior 전용. */
  @Put('senior-profile')
  @Roles('senior')
  async updateSeniorProfile(
    @CurrentUser() user: AuthUser | undefined,
    @Body() dto: UpdateSeniorProfileDto,
  ) {
    if (!user) throw new UnauthorizedException();
    return this.profile.upsertSeniorProfile(user.id, dto);
  }

  /** PUT /v3/me/employer-profile — employer 전용. */
  @Put('employer-profile')
  @Roles('employer')
  async updateEmployerProfile(
    @CurrentUser() user: AuthUser | undefined,
    @Body() dto: UpdateEmployerProfileDto,
  ) {
    if (!user) throw new UnauthorizedException();
    return this.profile.upsertEmployerProfile(user.id, dto);
  }

  /** PUT /v3/me/payout-account — senior 전용. */
  @Put('payout-account')
  @Roles('senior')
  async updatePayoutAccount(
    @CurrentUser() user: AuthUser | undefined,
    @Body() dto: UpdatePayoutAccountDto,
  ) {
    if (!user) throw new UnauthorizedException();
    return this.payout.register(user.id, dto);
  }
}
