/**
 * 신청 상태 머신 (03_IMPL §M4.2) — 순수 함수.
 * 전이 검증을 서비스 밖 순수 함수로 분리해 DB 없이 단위 테스트 가능하게 한다(T14).
 *
 *   (none) ──apply()──▶ applied ──confirm()──▶ confirmed ──(M5)──▶ no_show / completed
 *   applied ──cancel()──▶ cancelled
 *   confirmed ──cancel()──▶ cancelled
 *
 * M4 는 applied/confirmed/cancelled 전이를 소유한다. confirmed→no_show/completed 전이는
 * M5 가 이벤트로 구동하나 enum/판정표는 본 파일이 단일 진실원천이다(타 모듈 재정의 금지).
 */
import type { ApplicationStatus } from './enums/match.enums';

export const ALLOWED_APPLICATION_TRANSITIONS: Record<
  ApplicationStatus,
  readonly ApplicationStatus[]
> = {
  applied: ['confirmed', 'cancelled'],
  confirmed: ['cancelled', 'no_show', 'completed'],
  cancelled: [],
  no_show: [],
  completed: [],
} as const;

/** 종단 상태(추가 전이 불가) 여부. */
export function isApplicationTerminal(status: ApplicationStatus): boolean {
  return ALLOWED_APPLICATION_TRANSITIONS[status].length === 0;
}

export type ApplicationTransitionDecision =
  | { kind: 'noop' } // 동일 상태 → 멱등
  | { kind: 'ok'; to: ApplicationStatus } // 합법 전이
  | { kind: 'illegal'; from: ApplicationStatus; to: ApplicationStatus }; // 비허용 전이

/**
 * 전이 판정(순수). 실제 영속화는 서비스가 결과를 보고 수행한다.
 * - 동일 상태: noop(멱등).
 * - 허용 전이: ok.
 * - 그 외: illegal → 서비스에서 422(비허용 전이 거부, T14).
 */
export function decideApplicationTransition(
  from: ApplicationStatus,
  to: ApplicationStatus,
): ApplicationTransitionDecision {
  if (from === to) return { kind: 'noop' };
  if (ALLOWED_APPLICATION_TRANSITIONS[from].includes(to)) return { kind: 'ok', to };
  return { kind: 'illegal', from, to };
}
