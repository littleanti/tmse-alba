import {
  decideApplicationTransition,
  isApplicationTerminal,
} from './application.state-machine';

describe('application.state-machine (M4 §2, 순수 함수, T14)', () => {
  it('applied → confirmed 는 합법', () => {
    expect(decideApplicationTransition('applied', 'confirmed')).toEqual({
      kind: 'ok',
      to: 'confirmed',
    });
  });

  it('applied → cancelled 는 합법', () => {
    expect(decideApplicationTransition('applied', 'cancelled').kind).toBe('ok');
  });

  it('confirmed → cancelled / no_show / completed 는 합법(M5 가 구동)', () => {
    expect(decideApplicationTransition('confirmed', 'cancelled').kind).toBe('ok');
    expect(decideApplicationTransition('confirmed', 'no_show').kind).toBe('ok');
    expect(decideApplicationTransition('confirmed', 'completed').kind).toBe('ok');
  });

  it('동일 상태는 noop(멱등)', () => {
    expect(decideApplicationTransition('confirmed', 'confirmed')).toEqual({ kind: 'noop' });
  });

  it('비허용 전이는 illegal (cancelled → confirmed)', () => {
    expect(decideApplicationTransition('cancelled', 'confirmed')).toEqual({
      kind: 'illegal',
      from: 'cancelled',
      to: 'confirmed',
    });
  });

  it('applied → completed 직접 전이는 illegal', () => {
    expect(decideApplicationTransition('applied', 'completed').kind).toBe('illegal');
  });

  it('종단 상태 판정', () => {
    expect(isApplicationTerminal('cancelled')).toBe(true);
    expect(isApplicationTerminal('completed')).toBe(true);
    expect(isApplicationTerminal('no_show')).toBe(true);
    expect(isApplicationTerminal('applied')).toBe(false);
    expect(isApplicationTerminal('confirmed')).toBe(false);
  });
});
