/**
 * 공고 상태 머신 (03_IMPL §M2.2.1 / §M2.5.2) — 순수 함수.
 * 전이 검증을 서비스 밖 순수 함수로 분리해 DB 없이 단위 테스트 가능하게 한다.
 *
 *   open ──▶ matching ──▶ filled ──▶ done
 *   (open/matching/filled) ──▶ cancelled  (임의 시점, 종료/완료 전)
 *   done/cancelled = 종단
 */
import type { JobStatus } from './enums/job.enums';

export const ALLOWED_TRANSITIONS: Record<JobStatus, readonly JobStatus[]> = {
  open: ['matching', 'cancelled'],
  matching: ['filled', 'cancelled'],
  filled: ['done', 'cancelled'],
  done: [],
  cancelled: [],
} as const;

/** 종단 상태(추가 전이 불가) 여부. */
export function isTerminal(status: JobStatus): boolean {
  return ALLOWED_TRANSITIONS[status].length === 0;
}

export type TransitionDecision =
  | { kind: 'noop' } // 동일 상태 → 멱등
  | { kind: 'ok'; to: JobStatus } // 합법 전이
  | { kind: 'illegal'; from: JobStatus; to: JobStatus }; // 불법 전이

/**
 * 전이 판정(순수). 실제 영속화는 서비스가 결과를 보고 수행한다.
 * - 동일 상태: noop(멱등). `/close` 가 done/cancelled 에 재호출되는 경우 포함.
 * - 허용 전이: ok.
 * - 그 외: illegal → 서비스에서 409.
 */
export function decideTransition(from: JobStatus, to: JobStatus): TransitionDecision {
  if (from === to) return { kind: 'noop' };
  if (ALLOWED_TRANSITIONS[from].includes(to)) return { kind: 'ok', to };
  return { kind: 'illegal', from, to };
}
