import {
  Body,
  Controller,
  Get,
  Post,
  Query,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import type { Response } from 'express';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser, type AuthUser } from '../../common/decorators/current-user.decorator';
import { PayoutService } from './payout.service';
import { PreviewQueryDto } from './dto/preview-query.dto';
import { AutoRequestDto } from './dto/auto-request.dto';

/**
 * 지급 컨트롤러 (03_IMPL §M6.3).
 * GET  /v3/payouts/preview       — 지급 미리보기 (S, E, A).
 * POST /v3/payouts/auto-request  — 멱등 지급 요청 (Sys, A). 신규 201 / 멱등 히트 200.
 * GET  /v3/me/wallet             — 시니어 지갑·누적 소득 (S 본인).
 */
@Controller()
export class PayoutController {
  constructor(private readonly payout: PayoutService) {}

  @Get('payouts/preview')
  @Roles('senior', 'employer', 'agency_admin')
  async preview(
    @CurrentUser() user: AuthUser | undefined,
    @Query() query: PreviewQueryDto,
  ) {
    if (!user) throw new UnauthorizedException();
    return this.payout.preview(user, query.applicationId);
  }

  @Post('payouts/auto-request')
  @Roles('system', 'agency_admin')
  async autoRequest(
    @CurrentUser() user: AuthUser | undefined,
    @Body() dto: AutoRequestDto,
    @Res({ passthrough: true }) res: Response,
  ) {
    if (!user) throw new UnauthorizedException();
    const { payout, duplicated } = await this.payout.autoRequest(
      dto.applicationId,
      dto.completionProofId,
    );
    res.status(duplicated ? 200 : 201); // 멱등 히트 200 / 신규 201
    return {
      payoutId: payout.id,
      status: payout.status,
      idempotencyKey: payout.idempotencyKey,
      net: payout.net,
      duplicated,
    };
  }

  @Get('me/wallet')
  @Roles('senior')
  async wallet(@CurrentUser() user: AuthUser | undefined, @Query('year') year?: string) {
    if (!user) throw new UnauthorizedException();
    const y = year ? Number(year) : new Date().getFullYear();
    return this.payout.wallet(user.id, y);
  }
}
