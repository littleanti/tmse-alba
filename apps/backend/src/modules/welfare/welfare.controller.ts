import {
  Controller,
  ForbiddenException,
  Get,
  Query,
  UnauthorizedException,
} from '@nestjs/common';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser, type AuthUser } from '../../common/decorators/current-user.decorator';
import { WelfareService } from './welfare.service';
import { WelfareStateQueryDto } from './dto/welfare-state-query.dto';

/**
 * 복지 컴플라이언스 컨트롤러 (03_IMPL §M6.3.4).
 * GET /v3/compliance/welfare-state — 복지 위험 상태(자격 판정 아님 고지 + ruleVersion).
 * RBAC: senior(본인만), agency_admin(seniorId 지정).
 */
@Controller('compliance')
export class WelfareController {
  constructor(private readonly welfare: WelfareService) {}

  @Get('welfare-state')
  @Roles('senior', 'agency_admin')
  async welfareState(
    @CurrentUser() user: AuthUser | undefined,
    @Query() query: WelfareStateQueryDto,
  ) {
    if (!user) throw new UnauthorizedException();

    // RBAC: senior 는 본인만. agency_admin 은 seniorId 를 지정해야 한다.
    let seniorId: string;
    if (user.role === 'senior') {
      if (query.seniorId && query.seniorId !== user.id) {
        throw new ForbiddenException('seniors can only view their own welfare state');
      }
      seniorId = user.id;
    } else {
      if (!query.seniorId) throw new ForbiddenException('seniorId required');
      seniorId = query.seniorId;
    }

    const year = query.year ?? new Date().getFullYear();
    return this.welfare.evaluate(seniorId, year);
  }
}
