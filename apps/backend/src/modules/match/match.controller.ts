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
import { MatchService } from './match.service';
import { RecommendationsService } from './recommendations.service';
import { WorkersService } from './workers.service';
import { AutoSearchDto } from './dto/auto-search.dto';
import { PrismaService } from '../../common/prisma/prisma.service';

interface JobRowLite {
  id: string;
  title: string;
  workType: string;
  wagePerDay: number;
  workDate: Date | string;
  startTime: string;
  endTime: string;
  intensity: string;
  pickupRequired: boolean;
}

function toDateString(v: Date | string): string {
  return typeof v === 'string' ? v.slice(0, 10) : v.toISOString().slice(0, 10);
}

/**
 * /v3/match, /v3/jobs/{id}/recommendations 컨트롤러 (03_IMPL §M4.4.1/§M4.4.4).
 * RBAC 는 글로벌 JwtAuthGuard + RolesGuard(@Roles). 본인 스코프는 service 에서 재검증.
 */
@Controller()
export class MatchController {
  constructor(
    private readonly match: MatchService,
    private readonly recommendations: RecommendationsService,
    private readonly workers: WorkersService,
    private readonly prisma: PrismaService,
  ) {}

  /** POST /v3/match/auto-search — 자동 후보 조회. senior(본인)/system. */
  @Post('match/auto-search')
  @HttpCode(200)
  @Roles('senior', 'system')
  async autoSearch(@CurrentUser() user: AuthUser | undefined, @Body() dto: AutoSearchDto) {
    if (!user) throw new UnauthorizedException();
    const result = await this.match.autoSearch(user.id, dto);

    // 후보 공고 상세 로드(응답 조립). 후보 수는 최대 3개.
    const jobs = (await this.prisma.job.findMany({
      where: { id: { in: result.recommendations.map((c) => c.jobId) } },
    })) as unknown as JobRowLite[];
    const jobById = new Map(jobs.map((j) => [j.id, j]));

    return {
      recommendations: result.recommendations.map((c) => {
        const j = jobById.get(c.jobId);
        return {
          recommendation_id: result.recommendationIds.get(c.jobId) ?? null,
          rank: c.rank,
          job: j
            ? {
                job_id: j.id,
                title: j.title,
                work_type: j.workType,
                wage_per_day: j.wagePerDay,
                work_date: toDateString(j.workDate),
                start_time: j.startTime,
                end_time: j.endTime,
                work_intensity: j.intensity,
                pickup_required: j.pickupRequired,
                payout_day: toDateString(j.workDate),
                distance_m: c.distanceM,
              }
            : { job_id: c.jobId, distance_m: c.distanceM },
          score: c.score,
          breakdown: {
            distance_score: c.breakdown.distance_score,
            work_fit_score: c.breakdown.work_fit_score,
            mobility_score: c.breakdown.mobility_success_score,
            schedule_score: c.breakdown.schedule_fit_score,
            trust_score: c.breakdown.trust_score,
            welfare_safety_score: c.breakdown.welfare_safety_score,
          },
        };
      }),
      shown_at: result.shownAt.toISOString(),
      elapsed_ms: result.elapsedMs,
    };
  }

  /** GET /v3/jobs/{id}/recommendations — 구인자 추천/확정 현황. employer(본인)/agency_admin/system. */
  @Get('jobs/:id/recommendations')
  @Roles('employer', 'agency_admin', 'system')
  async forJob(
    @CurrentUser() user: AuthUser | undefined,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    if (!user) throw new UnauthorizedException();
    return this.recommendations.forJob(id, user);
  }

  /** GET /v3/jobs/{id}/workers — 공고별 근무자 목록(출근/검증 상태). employer(본인)/agency_admin/system. */
  @Get('jobs/:id/workers')
  @Roles('employer', 'agency_admin', 'system')
  async workersForJob(
    @CurrentUser() user: AuthUser | undefined,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    if (!user) throw new UnauthorizedException();
    return this.workers.forJob(id, user);
  }
}
