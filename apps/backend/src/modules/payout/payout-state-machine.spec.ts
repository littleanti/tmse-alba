import {
  canTransition,
  transition,
  IllegalPayoutTransitionError,
  type PayoutStatus,
} from './payout-state-machine';

/**
 * PayoutStateMachine 테스트 (03_IMPL §M6.6, TRD §8.5).
 * 허용 전이만 통과하고 불법 전이는 IllegalPayoutTransitionError.
 */
describe('payout state machine', () => {
  const legal: [PayoutStatus, PayoutStatus][] = [
    ['pending', 'requested'],
    ['pending', 'held'],
    ['requested', 'paid'],
    ['requested', 'failed'],
    ['failed', 'retrying'],
    ['failed', 'held'],
    ['retrying', 'requested'],
    ['held', 'requested'],
  ];

  it.each(legal)('허용 전이 %s→%s', (from, to) => {
    expect(canTransition(from, to)).toBe(true);
    const e = transition({ status: from }, to);
    expect(e.status).toBe(to);
  });

  const illegal: [PayoutStatus, PayoutStatus][] = [
    ['paid', 'requested'], // 종단에서 재요청 불가
    ['paid', 'failed'],
    ['pending', 'paid'], // 요청 없이 지급 불가
    ['requested', 'retrying'], // requested 는 paid/failed 만
    ['retrying', 'paid'],
    ['held', 'paid'],
  ];

  it.each(illegal)('불법 전이 %s→%s 는 예외', (from, to) => {
    expect(canTransition(from, to)).toBe(false);
    expect(() => transition({ status: from }, to)).toThrow(IllegalPayoutTransitionError);
  });

  it('paid 는 종단(어떤 전이도 불가)', () => {
    expect(() => transition({ status: 'paid' }, 'requested')).toThrow(
      /illegal transition paid→requested/,
    );
  });
});
