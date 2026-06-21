import { Controller, Get, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser, type AuthUser } from '../../common/decorators/current-user.decorator';
import { TrustService } from './application/trust.service';
import { RiskService } from './application/risk.service';
import { gradeOf } from './application/trust-scoring';
import type { TrustStateResponse } from './dto/trust-state.response.dto';

/**
 * TrustController (03_IMPL §M7.3) — 본인 신뢰 상태 조회.
 * GET /v3/me/trust-state — JWT sub 로 대상 결정(본인만). 신뢰 점수 미생성 시 404.
 * RBAC: senior, employer(본인 자원만). 타인 조회 경로 없음(항상 sub 기준).
 */
@Controller('me')
export class TrustController {
  constructor(
    private readonly trust: TrustService,
    private readonly risk: RiskService,
  ) {}

  @Get('trust-state')
  @Roles('senior', 'employer')
  async trustState(@CurrentUser() user: AuthUser | undefined): Promise<TrustStateResponse> {
    if (!user) throw new UnauthorizedException();

    const t = await this.trust.getScore(user.id);
    if (!t) {
      // 최초 1회 신청 전(신뢰 점수 미생성) → 404(03_IMPL §M7.3 상태코드).
      throw new NotFoundException('trust score not initialized');
    }

    const active = await this.risk.listActive(user.id);

    return {
      userId: user.id,
      trust: {
        score: t.score,
        grade: gradeOf(t.score),
        completedJobs: t.completedJobs,
        noShowCount: t.noShowCount,
        cancellationCount: t.cancellationCount,
        attendanceConfidenceAvg: t.attendanceConfidenceAvg,
        mobilitySuccessAvg: t.mobilitySuccessAvg,
        peerRatingAvg: t.peerRatingAvg,
        restrictionUntil: t.restrictionUntil ? t.restrictionUntil.toISOString() : null,
        ruleVersion: t.ruleVersion,
      },
      activeRiskSignals: active.map((r) => ({
        id: r.id,
        type: r.type,
        severity: r.severity,
        reason: r.reason,
        autoAction: r.autoAction,
        createdAt: r.createdAt.toISOString(),
      })),
    };
  }
}
