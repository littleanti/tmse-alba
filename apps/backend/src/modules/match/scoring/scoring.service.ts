import { Injectable } from '@nestjs/common';
import type { JobWorkType } from '../../job/enums/job.enums';
import type { TimeWindow } from '../enums/match.enums';
import type { EnrichedJobView } from './job-view';
import {
  distanceScore,
  mobilitySuccessScore,
  scheduleFitScore,
  totalScore,
  trustScore,
  welfareSafetyScore,
  workFitScore,
  type ScoreBreakdown,
} from './scoring';
import { rankCandidates, type ScoredCandidate, type UnrankedCandidate } from './ranking';

export interface ScoringContext {
  timeWindow: TimeWindow;
  preferredWorkTypes: JobWorkType[];
  avoidWorkTypes: JobWorkType[];
}

/**
 * ScoringService (03_IMPL §M4.7) — 6종 점수 산출 + 가중합 + 상위 컷/타이브레이크 조립.
 * 모든 산출식은 순수 함수(scoring.ts/ranking.ts)이며 본 서비스는 조립만 한다
 * (M5/M6/M7 어댑터 교체 시 본문 수정 금지).
 */
@Injectable()
export class ScoringService {
  /** 단일 후보의 6종 breakdown 산출(순수 함수 조립). */
  breakdownOf(j: EnrichedJobView, ctx: ScoringContext): ScoreBreakdown {
    return {
      distance_score: distanceScore(j.distanceM),
      work_fit_score: workFitScore(j.workType, ctx.preferredWorkTypes, ctx.avoidWorkTypes),
      mobility_success_score: mobilitySuccessScore(j.distanceM, j.pickupRequired),
      schedule_fit_score: scheduleFitScore(ctx.timeWindow, j.startTime),
      trust_score: trustScore(j._trust),
      welfare_safety_score: welfareSafetyScore(j._welfare),
    };
  }

  /** 후보 풀 → 점수화 → 상위 min(limit,3) 컷 + rank 부여(타이브레이크 포함). */
  scoreAndRank(
    rows: EnrichedJobView[],
    ctx: ScoringContext,
    limit: number,
  ): ScoredCandidate[] {
    const scored: UnrankedCandidate[] = rows.map((j) => {
      const breakdown = this.breakdownOf(j, ctx);
      return {
        jobId: j.jobId,
        score: totalScore(breakdown),
        breakdown,
        distanceM: j.distanceM,
      };
    });
    return rankCandidates(scored, limit);
  }
}
