/**
 * 점수 모델 (03_IMPL §M4.7, TRD §8.2) — 순수 함수.
 * 6종 산출식 + 가중합. DB/외부 의존성 없이 단위 테스트한다(T2·T8·T13).
 * MatchService 는 이 함수들을 조립만 하며 본문을 수정하지 않는다(M5/M6/M7 어댑터 교체 대비).
 */
import type { TimeWindow } from '../enums/match.enums';
import type { TrustSnapshot } from '../ports/trust.port';
import type { WelfareSnapshot } from '../ports/welfare.port';

/** 가중치(TRD §8.2). 합 = 1.0. */
export const SCORE_WEIGHTS = {
  distance: 0.25,
  work_fit: 0.2,
  mobility: 0.2,
  schedule: 0.15,
  trust: 0.1,
  welfare: 0.1,
} as const;

/** 거리 점수 D_MAX(선형 감쇠 기준 반경, m). */
export const DISTANCE_SCORE_DMAX_M = 10_000;
/** 통근 성공 1차 모델 픽업 가용 반경(m). */
export const MOBILITY_REACH_M = 15_000;
/** 픽업 제공 시 통근 안정성 가산. */
export const MOBILITY_PICKUP_BUFFER = 0.15;

export interface ScoreBreakdown {
  distance_score: number;
  work_fit_score: number;
  mobility_success_score: number;
  schedule_fit_score: number;
  trust_score: number;
  welfare_safety_score: number;
}

export function clamp01(x: number): number {
  return Math.max(0, Math.min(1, x));
}

/** 가중합(소수 4자리). Σ(가중치 × 점수). (T13) */
export function totalScore(b: ScoreBreakdown): number {
  return +(
    SCORE_WEIGHTS.distance * b.distance_score +
    SCORE_WEIGHTS.work_fit * b.work_fit_score +
    SCORE_WEIGHTS.mobility * b.mobility_success_score +
    SCORE_WEIGHTS.schedule * b.schedule_fit_score +
    SCORE_WEIGHTS.trust * b.trust_score +
    SCORE_WEIGHTS.welfare * b.welfare_safety_score
  ).toFixed(4);
}

/** 0..1, 거리 클수록 감소. D_MAX 기준 선형 감쇠(반경 밖=0). (T2) */
export function distanceScore(distanceM: number, dMax = DISTANCE_SCORE_DMAX_M): number {
  return clamp01(1 - distanceM / dMax);
}

/** 작업 적합: 회피=0(하드필터 선제외), 선호 일치 1.0, 무관 0.6. (T5) */
export function workFitScore(jobType: string, prefs: string[], avoid: string[]): number {
  if (avoid.includes(jobType)) return 0;
  if (prefs.includes(jobType)) return 1.0;
  return 0.6;
}

/** 통근 성공 1차 단순 모델 = 거리 기반 + 픽업 버퍼 보정. (T8) */
export function mobilitySuccessScore(distanceM: number, pickupRequired: boolean): number {
  const base = clamp01(1 - distanceM / MOBILITY_REACH_M);
  const buffer = pickupRequired ? MOBILITY_PICKUP_BUFFER : 0.0;
  return clamp01(base + buffer);
}

/** 시간대 적합: 요청 time_window 와 공고 시작시각 매칭(오전/오후/무관). */
export function scheduleFitScore(window: TimeWindow, startTime: string): number {
  if (window === 'any') return 0.8;
  const h = parseInt(startTime.slice(0, 2), 10);
  const inMorning = h < 12;
  return (window === 'morning' ? inMorning : !inMorning) ? 1.0 : 0.4;
}

/** 신뢰: TrustPort 정규화 점수 그대로(스텁 0.7). M7 교체 시 구성요소 합산. */
export function trustScore(t: TrustSnapshot): number {
  return clamp01(t.score);
}

/** 복지 안전: WelfarePort safetyScore(스텁 0.65). M6 교체 시 룰 기반. */
export function welfareSafetyScore(w: WelfareSnapshot): number {
  return clamp01(w.safetyScore);
}
