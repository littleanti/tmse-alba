/**
 * 핵심 지표 10종 순수 산출 함수 (03_IMPL §M8.5.2).
 *
 * "원천 행 배열 입력 → 지표 출력" 형태의 순수 함수로 분리해 DB 없이 단위 테스트한다.
 * SQL 의존부(원천 행 집계)는 MetricSourcePort 가 담당하고, 본 모듈은 집계 결과 카운트만 받아
 * 분자/분모/value 를 계산한다. 비율은 value = num/den (분모 0 → value=0).
 *
 * 지표 키 목록·정의는 03_IMPL §M8.5.2 표를 단일 출처로 한다.
 */

import { computeBudget, type BudgetExecution, type PayoutRow } from './budget.calc';

/** 비율/카운트 지표 표준 출력. */
export interface MetricValue {
  value: number;
  numerator: number | null;
  denominator: number | null;
}

/** §M8.5.2 — metric_key 목록(코드 단일 출처). */
export const METRIC_KEYS = [
  'auto_apply_completion_rate',
  'match_confirmation_rate',
  'boarding_confirmation_rate',
  'checkin_confirmation_rate',
  'work_completion_verification_rate',
  'payout_success_rate',
  'no_show_rate',
  'budget_execution_rate',
  'participant_count',
  'high_risk_alert_count',
] as const;

export type MetricKey = (typeof METRIC_KEYS)[number];

/** 지표 묶음(10종). */
export type MetricBundle = Record<MetricKey, MetricValue>;

/**
 * 비율 산출 공통 헬퍼 (03_IMPL §M8.5.2).
 * 분모 0 이면 value=0(예외 없음, 테스트 §M8.11 "분모 0").
 */
export function ratio(num: number, den: number): MetricValue {
  return {
    value: den > 0 ? round4(num / den) : 0,
    numerator: num,
    denominator: den,
  };
}

/** 카운트 지표(분모 null). */
export function count(n: number): MetricValue {
  return { value: n, numerator: n, denominator: null };
}

/** 소수 4자리 반올림(스키마 NUMERIC(18,4) 정합). */
export function round4(n: number): number {
  return +n.toFixed(4);
}

/**
 * MetricSourcePort 가 채워 주는 원천 집계 카운트 입력.
 * 각 필드는 (agency_id, program_id, period) 스코프로 이미 집계된 값이다.
 */
export interface MetricSourceCounts {
  /** 신청(자동 신청 완료): 시니어 단독 완료된 Application 수 */
  autoApplyCompleted: number;
  /** 신청 시도(VoiceIntent 기반 신청 진입) 수 */
  applyAttempts: number;
  /** Application.status=confirmed 수 */
  applicationsConfirmed: number;
  /** 제시된 MatchRecommendation 중 신청(applied) 수 */
  recommendationsApplied: number;
  /** BoardingEvent 생성된 MobilityPlan 수 */
  boardingsDone: number;
  /** 픽업 필요(MobilityPlan 생성) 건수 */
  boardingsRequired: number;
  /** AttendanceEvent.type=check_in 보유 Application 수 */
  checkIns: number;
  /** WorkCompletionProof.status=verified 수 */
  completionsVerified: number;
  /** 생성된 WorkCompletionProof 수 */
  completionsTotal: number;
  /** Payout.status=paid 수 */
  payoutsPaid: number;
  /** 지급 요청 생성(requested 이상) Payout 수 */
  payoutsRequested: number;
  /** Application.status=no_show 수 */
  noShows: number;
  /** 기간 내 1회 이상 확정/완료한 distinct senior 수 */
  participants: number;
  /** RiskSignal.severity=block 미해소 건수 */
  highRiskAlerts: number;
}

export interface BudgetInput {
  programBudget: number;
  payouts: PayoutRow[];
}

/**
 * 핵심 지표 10종 산출 (원천 집계 카운트 + 예산 입력 → 지표 묶음).
 * 순수 함수: 동일 입력 → 동일 출력. DB 비의존.
 */
export function computeMetrics(c: MetricSourceCounts, budget: BudgetInput): MetricBundle {
  const exec: BudgetExecution = computeBudget(budget.programBudget, budget.payouts);
  return {
    auto_apply_completion_rate: ratio(c.autoApplyCompleted, c.applyAttempts),
    match_confirmation_rate: ratio(c.applicationsConfirmed, c.recommendationsApplied),
    boarding_confirmation_rate: ratio(c.boardingsDone, c.boardingsRequired),
    checkin_confirmation_rate: ratio(c.checkIns, c.applicationsConfirmed),
    work_completion_verification_rate: ratio(c.completionsVerified, c.completionsTotal),
    payout_success_rate: ratio(c.payoutsPaid, c.payoutsRequested),
    no_show_rate: ratio(c.noShows, c.applicationsConfirmed),
    budget_execution_rate: {
      value: exec.executionRate,
      numerator: exec.executed,
      denominator: exec.total,
    },
    participant_count: count(c.participants),
    high_risk_alert_count: count(c.highRiskAlerts),
  };
}
