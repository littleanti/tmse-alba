/**
 * 지급 상태 머신 (03_IMPL §M6.6, TRD §8.5) — 허용 전이만 통과, 불법 전이는 예외.
 * 순수 로직(외부 의존 없음)으로 분리해 단위 테스트한다(03_IMPL §M6.9 "불법 전이 예외").
 *
 *   pending → requested → paid
 *      │          │
 *      │          └→ failed → retrying → requested
 *      └→ held (held → requested: 운영자 수동 재개)
 */

export type PayoutStatus = 'pending' | 'requested' | 'paid' | 'failed' | 'retrying' | 'held';

export const ALLOWED_TRANSITIONS: Record<PayoutStatus, readonly PayoutStatus[]> = {
  pending: ['requested', 'held'],
  requested: ['paid', 'failed'],
  failed: ['retrying', 'held'],
  retrying: ['requested'],
  paid: [],
  held: ['requested'],
};

/** 불법 전이 신호용 에러(컨트롤러/필터가 식별 가능하도록 name 고정). */
export class IllegalPayoutTransitionError extends Error {
  constructor(
    readonly from: PayoutStatus,
    readonly to: PayoutStatus,
  ) {
    super(`illegal transition ${from}→${to}`);
    this.name = 'IllegalPayoutTransitionError';
  }
}

/** from→to 가 허용 전이인지. */
export function canTransition(from: PayoutStatus, to: PayoutStatus): boolean {
  return ALLOWED_TRANSITIONS[from]?.includes(to) ?? false;
}

/**
 * 상태 전이를 적용한다(mutate). 허용되지 않으면 IllegalPayoutTransitionError.
 * updated_at 은 호출부 persist 시점에 함께 갱신한다(여기서는 상태만 바꾼다).
 */
export function transition<T extends { status: PayoutStatus }>(entity: T, next: PayoutStatus): T {
  if (!canTransition(entity.status, next)) {
    throw new IllegalPayoutTransitionError(entity.status, next);
  }
  entity.status = next;
  return entity;
}
