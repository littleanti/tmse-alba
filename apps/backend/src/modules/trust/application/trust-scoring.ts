/**
 * 신뢰 점수 산출식 (03_IMPL §M7.5.1, PRD §11.2) — 순수 함수.
 * 다섯 구성요소(완료횟수·출근확인률·취소패턴·통근성공률·상호평가)를 각각 0~1로
 * 정규화한 뒤 가중 합산한다. DB/외부 의존성 없이 단위 테스트한다(T1~T3).
 * 가중치는 rule_version 으로 추적한다(가중치 변경 = 새 버전).
 */
import type { TrustGrade } from '../enums/trust.enums';

/** 산출식 버전(가중치 추적). 가중치/곡선을 바꾸면 새 버전을 발급한다. */
export const TRUST_RULE_VERSION = 'trust-2026.1';

/** 가중치(PRD §11.2). 합 = 1.00. */
export const TRUST_WEIGHTS = {
  completion: 0.3, // 완료 횟수(성실 근무 이력)
  attendance: 0.25, // 자동 출근 확인률(출근 신뢰도)
  cancel: 0.15, // 취소 패턴(위험 예측, 감점 성격)
  mobility: 0.2, // 통근 성공률(픽업·거리 매칭 보정)
  peer: 0.1, // 상호 평가(작업 적합성 보정)
} as const;

/** 취소/임박취소/노쇼 1건당 감점(취소 패턴 점수). 노쇼가 가장 크다. */
export const CANCEL_PENALTY = {
  cancellation: 0.05,
  lateCancellation: 0.15,
  noShow: 0.4,
} as const;

/** 상호평가 이력 없을 때 중립값, 표본 보정 상한(건). */
export const PEER_NEUTRAL = 0.6;
export const PEER_SHRINK_SAMPLE = 5;
/** 완료횟수 포화 상수(5건 부근에서 빠르게 1.0 접근). */
export const COMPLETION_SATURATION = 5;

export interface TrustScoreInput {
  completedJobs: number;
  attendanceConfidenceAvg: number; // 0~1
  cancellationCount: number;
  lateCancellationCount: number;
  noShowCount: number;
  mobilitySuccessAvg: number; // 0~1
  peerRatingAvg: number | null; // 1~5, null이면 중립
  peerRatingCount: number;
}

export function clamp01(x: number): number {
  return Math.max(0, Math.min(1, x));
}

export function round3(x: number): number {
  return Math.round(x * 1000) / 1000;
}

/** 완료 횟수 → 0~1 포화 곡선(약 10건에서 1.0 근접). (T1) */
export function completionScore(n: number): number {
  if (n <= 0) return 0;
  return clamp01(1 - Math.exp(-n / COMPLETION_SATURATION));
}

/** 취소 패턴 → 0~1 신뢰도(취소·임박취소·노쇼가 많을수록 0에 수렴). (T2) */
export function cancellationScore(
  cancel: number,
  lateCancel: number,
  noShow: number,
): number {
  const penalty =
    cancel * CANCEL_PENALTY.cancellation +
    lateCancel * CANCEL_PENALTY.lateCancellation +
    noShow * CANCEL_PENALTY.noShow;
  return clamp01(1 - penalty);
}

/** 상호평가 1~5 → 0~1. 이력 없으면 중립 0.6, 표본 5건 미만은 중립 쪽으로 수축. */
export function peerScore(avg: number | null, count: number): number {
  if (avg == null || count === 0) return PEER_NEUTRAL;
  const raw = (avg - 1) / 4; // 1→0, 5→1
  const shrink = Math.min(count, PEER_SHRINK_SAMPLE) / PEER_SHRINK_SAMPLE;
  return clamp01(PEER_NEUTRAL + (raw - PEER_NEUTRAL) * shrink);
}

/**
 * 5요소 가중합 신뢰 점수(0~1, 소수 3자리). (T1~T3)
 * 신규(완료 0, 평균 중립 0, 평점 없음)는 약 0.5 근방에서 출발하도록 곡선/중립값을 잡았다.
 */
export function computeTrustScore(i: TrustScoreInput): number {
  const s =
    TRUST_WEIGHTS.completion * completionScore(i.completedJobs) +
    TRUST_WEIGHTS.attendance * clamp01(i.attendanceConfidenceAvg) +
    TRUST_WEIGHTS.cancel *
      cancellationScore(i.cancellationCount, i.lateCancellationCount, i.noShowCount) +
    TRUST_WEIGHTS.mobility * clamp01(i.mobilitySuccessAvg) +
    TRUST_WEIGHTS.peer * peerScore(i.peerRatingAvg, i.peerRatingCount);
  return round3(clamp01(s));
}

/** 점수 → 등급(03_IMPL §M7.5.1). 경계: 0.8/0.5/0.3. */
export function gradeOf(score: number): TrustGrade {
  if (score >= 0.8) return 'good';
  if (score >= 0.5) return 'normal';
  if (score >= 0.3) return 'watch';
  return 'restricted';
}

/** 지수가중이동평균. 이력(prev)이 없으면(null/undefined) 첫 관측치로 초기화한다. */
export function ewma(prev: number | null | undefined, x: number, alpha = 0.2): number {
  if (prev == null || prev === 0) return round3(x);
  return round3(prev * (1 - alpha) + x * alpha);
}

/** 이동평균(상호평가): 기존 평균/표본수 + 신규 평점. 표본 없으면 신규값. */
export function movingAvg(
  prevAvg: number | null | undefined,
  prevCount: number,
  next: number,
): number {
  if (prevAvg == null || prevCount <= 0) return round3(next);
  return round3((prevAvg * prevCount + next) / (prevCount + 1));
}
