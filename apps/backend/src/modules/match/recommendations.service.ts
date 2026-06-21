import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { maskKoreanName, trustBand } from './masking';
import type { AuthUser } from '../../common/decorators/current-user.decorator';
import type { ApplicationStatus, MatchRecoStatus } from './enums/match.enums';

export interface RecommendationsView {
  job_id: string;
  headcount: number;
  confirmed_count: number;
  applied_count: number;
  status: string;
  candidates: Array<{
    senior_masked_name: string;
    rank: number;
    score: number;
    application_status: ApplicationStatus | 'none';
    distance_m: number;
    trust_band: 'low' | 'mid' | 'high';
  }>;
}

interface JobRowLite {
  id: string;
  employerId: string;
  headcount: number;
  status: string;
}

interface RecoRow {
  id: string;
  jobId: string;
  seniorId: string;
  score: unknown; // Decimal | number
  trustScore: unknown;
  distanceM: number;
  rank: number;
  status: MatchRecoStatus;
}

interface AppRow {
  seniorId: string;
  status: ApplicationStatus;
}

interface UserRow {
  id: string;
  name: string | null;
}

function toNum(v: unknown): number {
  return typeof v === 'number' ? v : Number(v);
}

/**
 * RecommendationsService (03_IMPL §M4.4.4) — GET /v3/jobs/{id}/recommendations.
 * 구인자 본인 공고 / agency_admin / system 만. 시니어 PII 는 마스킹(이름·연락처 비노출).
 */
@Injectable()
export class RecommendationsService {
  constructor(private readonly prisma: PrismaService) {}

  async forJob(jobId: string, actor: AuthUser): Promise<RecommendationsView> {
    const job = (await this.prisma.job.findUnique({
      where: { id: jobId },
    })) as unknown as JobRowLite | null;
    if (!job) throw new NotFoundException('job not found');
    await this.assertVisible(job, actor);

    const recos = (await this.prisma.matchRecommendation.findMany({
      where: { jobId, status: { in: ['shown', 'accepted'] } },
      orderBy: { rank: 'asc' },
    })) as unknown as RecoRow[];

    const apps = (await this.prisma.application.findMany({
      where: { jobId },
    })) as unknown as AppRow[];
    const appBySenior = new Map<string, ApplicationStatus>();
    for (const a of apps) {
      // 활성/최신 상태 우선(confirmed > applied > 기타)
      const prev = appBySenior.get(a.seniorId);
      if (!prev || rankStatus(a.status) > rankStatus(prev)) appBySenior.set(a.seniorId, a.status);
    }

    const confirmedCount = apps.filter((a) => a.status === 'confirmed').length;
    const appliedCount = apps.filter((a) => a.status === 'applied').length;

    // 시니어 이름(마스킹용) 로드
    const seniorIds = [...new Set(recos.map((r) => r.seniorId))];
    const users = (await this.prisma.user.findMany({
      where: { id: { in: seniorIds } },
    })) as unknown as UserRow[];
    const nameById = new Map(users.map((u) => [u.id, u.name]));

    return {
      job_id: job.id,
      headcount: job.headcount,
      confirmed_count: confirmedCount,
      applied_count: appliedCount,
      status: job.status,
      candidates: recos.map((r) => ({
        senior_masked_name: maskKoreanName(nameById.get(r.seniorId)),
        rank: r.rank,
        score: +toNum(r.score).toFixed(4),
        application_status: appBySenior.get(r.seniorId) ?? 'none',
        distance_m: r.distanceM,
        trust_band: trustBand(toNum(r.trustScore)),
      })),
    };
  }

  private async assertVisible(job: JobRowLite, actor: AuthUser): Promise<void> {
    if (actor.role === 'system') return;
    if (actor.role === 'employer') {
      if (job.employerId !== actor.id) throw new ForbiddenException('not your job');
      return;
    }
    if (actor.role === 'agency_admin') return; // agency 스코프는 JobService 가시성과 동일 취급(상위 가드)
    throw new ForbiddenException('role cannot view recommendations');
  }
}

function rankStatus(s: ApplicationStatus): number {
  const order: Record<ApplicationStatus, number> = {
    confirmed: 5,
    applied: 4,
    completed: 3,
    no_show: 2,
    cancelled: 1,
  };
  return order[s] ?? 0;
}
