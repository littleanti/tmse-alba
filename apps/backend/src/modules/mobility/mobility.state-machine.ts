/**
 * MobilityPlan 상태 머신 (03_IMPL §M5.9) — 순수 함수.
 * 전이 검증을 서비스 밖 순수 함수로 분리해 DB 없이 단위 테스트 가능하게 한다.
 *
 *   planned ──(boarding-event 검증 성공)──▶ boarding ──(작업지 지오펜스 진입)──▶ arrived
 *      │                                        │
 *      └──(pickup_time + grace 초과, 미탑승)────┴──▶ failed
 *
 * 역전이(arrived→boarding 등)는 금지(가드). 종단 상태: arrived / failed.
 */
import type { MobilityStatus } from './enums/mobility.enums';

export const ALLOWED_MOBILITY_TRANSITIONS: Record<MobilityStatus, readonly MobilityStatus[]> = {
  planned: ['boarding', 'failed'],
  boarding: ['arrived', 'failed'],
  arrived: [],
  failed: [],
} as const;

export function isMobilityTerminal(status: MobilityStatus): boolean {
  return ALLOWED_MOBILITY_TRANSITIONS[status].length === 0;
}

export type MobilityTransitionDecision =
  | { kind: 'noop' } // 동일 상태 → 멱등
  | { kind: 'ok'; to: MobilityStatus } // 합법 전이
  | { kind: 'illegal'; from: MobilityStatus; to: MobilityStatus }; // 비허용 전이(역전이 포함)

export function decideMobilityTransition(
  from: MobilityStatus,
  to: MobilityStatus,
): MobilityTransitionDecision {
  if (from === to) return { kind: 'noop' };
  if (ALLOWED_MOBILITY_TRANSITIONS[from].includes(to)) return { kind: 'ok', to };
  return { kind: 'illegal', from, to };
}
