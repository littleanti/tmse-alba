import { Injectable, Logger, UnprocessableEntityException } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { CandidateRepository } from './candidate.repository';
import { HardFilterService } from './scoring/hard-filter.service';
import { ScoringService } from './scoring/scoring.service';
import {
  resolveCriteria,
  type ResolvedCriteria,
  type SeniorPrefDefaults,
} from './scoring/criteria-resolver';
import type { ScoredCandidate } from './scoring/ranking';
import type { AutoSearchDto } from './dto/auto-search.dto';
import type { ExtractedSlots } from '../voice/nlu/slots.types';
import type { JobWorkType } from '../job/enums/job.enums';

/** 노출 만료 기본 +30분(03_IMPL §M4.3 expires_at). */
export const RECO_TTL_MS = 30 * 60 * 1000;

export interface AutoSearchResult {
  recommendations: ScoredCandidate[];
  recommendationIds: Map<string, string>; // jobId → MatchRecommendation.id
  shownAt: Date;
  elapsedMs: number;
}

interface SeniorProfileRow {
  homeLat: number | null;
  homeLng: number | null;
  avoidWorkTypes: string[];
  mobilityPreference: string;
}

/**
 * MatchService (03_IMPL §M4.5) — 후보 산출 오케스트레이션.
 *   조건 해석(슬롯/criteria/프로필) → 1차 후보(거리/시간/회피/정원)
 *   → 포트 후처리(복지/신뢰/통근) → 점수화 + 상위 컷 → MatchRecommendation(status=shown) 영속화.
 * KPI: shownAt(후보 제시 시각) 기록 + elapsedMs 계측(§M4.10).
 */
@Injectable()
export class MatchService {
  private readonly logger = new Logger(MatchService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly candidates: CandidateRepository,
    private readonly hardFilter: HardFilterService,
    private readonly scoring: ScoringService,
  ) {}

  /** POST /v3/match/auto-search 본체. seniorId 는 컨트롤러(RBAC)에서 신뢰. */
  async autoSearch(seniorId: string, dto: AutoSearchDto): Promise<AutoSearchResult> {
    const startedAt = Date.now();

    // 1) 시니어 프로필(자택 좌표·회피·이동 선호) 로드
    const profile = (await this.prisma.seniorProfile.findUnique({
      where: { userId: seniorId },
    })) as unknown as SeniorProfileRow | null;
    if (!profile || profile.homeLat == null || profile.homeLng == null) {
      throw new UnprocessableEntityException('senior home location not set');
    }

    // 2) 음성 슬롯(있으면) 로드
    let slots: ExtractedSlots | null = null;
    if (dto.voice_intent_id) {
      const intent = await this.prisma.voiceIntent.findUnique({
        where: { id: dto.voice_intent_id },
      });
      if (!intent) throw new UnprocessableEntityException('voice intent not found');
      slots = (intent.extractedSlotsJson as unknown as ExtractedSlots) ?? null;
    }

    // 3) 조건 합성(순수 함수)
    const defaults: SeniorPrefDefaults = {
      avoidWorkTypes: (profile.avoidWorkTypes ?? []) as JobWorkType[],
      mobilityPreference: profile.mobilityPreference ?? 'pickup_ok',
    };
    const criteria: ResolvedCriteria = resolveCriteria({
      override: dto.criteria,
      slots,
      defaults,
    });

    // 4) 1차 후보(거리/시간/회피/정원) → 포트 후처리(복지/신뢰/통근)
    const home = { lat: profile.homeLat, lng: profile.homeLng };
    const pool = await this.candidates.findCandidates(seniorId, home, criteria);
    const enriched = await this.hardFilter.filter(seniorId, home, pool);

    // 5) 점수화 + 상위 컷 + 타이브레이크
    const limit = dto.limit ?? 2;
    const ranked = this.scoring.scoreAndRank(
      enriched,
      {
        timeWindow: criteria.timeWindow,
        preferredWorkTypes: criteria.workTypes,
        avoidWorkTypes: criteria.avoidWorkTypes,
      },
      limit,
    );

    // 6) MatchRecommendation(status=shown) 영속화 + KPI 노출 시각 기록
    const shownAt = new Date();
    const expiresAt = new Date(shownAt.getTime() + RECO_TTL_MS);
    const recommendationIds = new Map<string, string>();
    for (const c of ranked) {
      const b = c.breakdown;
      const saved = (await this.prisma.matchRecommendation.create({
        data: {
          jobId: c.jobId,
          seniorId,
          voiceIntentId: dto.voice_intent_id ?? null,
          score: c.score,
          distanceScore: b.distance_score,
          workFitScore: b.work_fit_score,
          mobilityScore: b.mobility_success_score,
          scheduleScore: b.schedule_fit_score,
          trustScore: b.trust_score,
          welfareRiskScore: b.welfare_safety_score,
          distanceM: c.distanceM,
          rank: c.rank,
          status: 'shown',
          shownAt,
          expiresAt,
        },
      })) as unknown as { id: string };
      recommendationIds.set(c.jobId, saved.id);
    }

    const elapsedMs = Date.now() - startedAt;
    // KPI 계측: 후보 제시 시각·소요·후보 수(§M4.10). OTel 스팬 속성 대용 구조화 로그.
    this.logger.log(
      `match.auto_search senior=${seniorId} candidate_count=${ranked.length} elapsed_ms=${elapsedMs}`,
    );
    await this.audit.record(
      'match.candidates_shown',
      'MatchRecommendation',
      null,
      { candidateCount: ranked.length, elapsedMs, voiceIntentId: dto.voice_intent_id ?? null },
      seniorId,
    );

    return { recommendations: ranked, recommendationIds, shownAt, elapsedMs };
  }
}
