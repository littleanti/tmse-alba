/**
 * 고위험 작업 판정 (03_IMPL §M7.5.5, PRD §11.3) — 순수 함수.
 * 공고의 작업강도·자세·짐무게를 점수화해 normal/warn/block 으로 분류한다.
 * Job(M2) enum 값(intensity/posture/loadWeight)을 입력으로 받으며 DB 의존이 없다(단위 테스트 T11).
 */

export type WorkRiskLevel = 'normal' | 'warn' | 'block';

export interface WorkRiskInput {
  intensity: string; // light | medium | heavy (Job.intensity)
  posture: string; // standing | sitting | bending | mixed (Job.posture)
  loadWeight: string; // none | light | medium | heavy (Job.loadWeight)
}

/** 작업강도 위험 가중(0~). heavy 가 가장 위험. */
const INTENSITY_RISK: Record<string, number> = { light: 0, medium: 1, heavy: 3 };
/** 자세 위험 가중. 굽힘/혼합이 허리 부담. */
const POSTURE_RISK: Record<string, number> = { sitting: 0, standing: 1, mixed: 1, bending: 2 };
/** 짐무게 위험 가중. heavy 단독으로 경고 임계 도달. */
const LOAD_RISK: Record<string, number> = { none: 0, light: 0, medium: 1, heavy: 3 };

/** 경고/차단 임계(합산 위험 점수). */
export const WORK_RISK_WARN_THRESHOLD = 3;
export const WORK_RISK_BLOCK_THRESHOLD = 6;

/** 합산 위험 점수(테스트/감사 근거 스냅샷용). */
export function workRiskScore(job: WorkRiskInput): number {
  return (
    (INTENSITY_RISK[job.intensity] ?? 0) +
    (POSTURE_RISK[job.posture] ?? 0) +
    (LOAD_RISK[job.loadWeight] ?? 0)
  );
}

/**
 * 고위험 작업 분류(03_IMPL §M7.5.5). (T11)
 * score >= BLOCK → block, >= WARN → warn, 그 외 normal.
 */
export function classifyWorkRisk(job: WorkRiskInput): WorkRiskLevel {
  const s = workRiskScore(job);
  if (s >= WORK_RISK_BLOCK_THRESHOLD) return 'block';
  if (s >= WORK_RISK_WARN_THRESHOLD) return 'warn';
  return 'normal';
}

/** 가족 알림 단계(출발·도착·귀가) → RiskSignal reason 매핑. */
export const FAMILY_NOTICE_REASON = {
  departure: 'family_departure',
  arrival: 'family_arrival',
  return_home: 'family_return_home',
} as const;

export type FamilyNoticeKind = keyof typeof FAMILY_NOTICE_REASON;
