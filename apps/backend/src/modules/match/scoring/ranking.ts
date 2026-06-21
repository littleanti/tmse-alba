/**
 * 후보 정렬·상위 컷·타이브레이크 (03_IMPL §M4.5/§M4.7) — 순수 함수.
 * 점수 내림차순 정렬 후 상위 min(limit,3) 컷, rank 1~3 부여. (T12)
 * 동점 타이브레이크: distance_score → trust_score → jobId. (§M4.5/§M4.7)
 */
import type { ScoreBreakdown } from './scoring';

export const MAX_CANDIDATES = 3;

export interface ScoredCandidate {
  jobId: string;
  score: number;
  breakdown: ScoreBreakdown;
  distanceM: number;
  rank: number; // rankCandidates 가 부여
}

/** rank 미부여 입력(랭킹 직전). */
export type UnrankedCandidate = Omit<ScoredCandidate, 'rank'>;

/**
 * 정렬 비교(내림차순 우선순위):
 *   1) score 큰 순
 *   2) 동점 시 distance_score 큰 순(가까울수록 높음)
 *   3) 그래도 동점이면 trust_score 큰 순
 *   4) 최종 동점이면 jobId 사전순(결정적)
 */
export function compareCandidates(a: UnrankedCandidate, b: UnrankedCandidate): number {
  if (b.score !== a.score) return b.score - a.score;
  if (b.breakdown.distance_score !== a.breakdown.distance_score) {
    return b.breakdown.distance_score - a.breakdown.distance_score;
  }
  if (b.breakdown.trust_score !== a.breakdown.trust_score) {
    return b.breakdown.trust_score - a.breakdown.trust_score;
  }
  return a.jobId < b.jobId ? -1 : a.jobId > b.jobId ? 1 : 0;
}

/**
 * 정렬 → 상위 min(limit, MAX_CANDIDATES) 컷 → rank 1..N 부여.
 * 입력 배열을 변형하지 않고 새 배열을 반환한다.
 */
export function rankCandidates(
  candidates: UnrankedCandidate[],
  limit: number,
): ScoredCandidate[] {
  const cut = Math.max(0, Math.min(limit, MAX_CANDIDATES));
  return [...candidates]
    .sort(compareCandidates)
    .slice(0, cut)
    .map((c, i) => ({ ...c, rank: i + 1 }));
}
