import {
  ConflictException,
  Controller,
  Get,
  HttpCode,
  HttpException,
  HttpStatus,
  NotFoundException,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { Roles } from '../../common/decorators/roles.decorator';
import { AutomationFailureRepository } from './automation-failure.repository';
import { AutomationFailureService } from './automation-failure.service';
import { FailuresQueryDto } from './dto/failures-query.dto';

/**
 * AutomationController (03_IMPL §M9.4.2/§M9.4.3) — 자동화 실패 현황/재시도.
 * AgencyAdmin 전용(senior/employer 는 RolesGuard 가 403, T-13).
 */
@Controller('v3/automation')
@Roles('agency_admin', 'system')
export class AutomationController {
  constructor(
    private readonly repo: AutomationFailureRepository,
    private readonly service: AutomationFailureService,
  ) {}

  /** GET /v3/automation/failures?type=&status=&groupBy=cause */
  @Get('failures')
  async failures(@Query() query: FailuresQueryDto) {
    return this.repo.summaryByCause(query.type, query.status);
  }

  /** POST /v3/automation/failures/{id}/retry — 수동 재시도(202). */
  @Post('failures/:id/retry')
  @HttpCode(HttpStatus.ACCEPTED)
  async retry(@Param('id') id: string) {
    try {
      const r = await this.service.manualRetry(id);
      return { ...r, enqueuedAt: new Date().toISOString() };
    } catch (err) {
      if (err instanceof ConflictException) {
        const m = err.message;
        // held → 423 Locked(법무/지급 게이트), resolved → 409.
        if (m.includes('held')) {
          // 423 Locked — 법무/지급 게이트로 잠김(이 NestJS 버전 HttpStatus enum 에 LOCKED 부재 → 숫자 코드).
          throw new HttpException('held — locked by gate', 423);
        }
        throw new ConflictException(m);
      }
      if (err instanceof NotFoundException) throw err;
      throw err;
    }
  }
}
