import {
  decideMobilityTransition,
  isMobilityTerminal,
  ALLOWED_MOBILITY_TRANSITIONS,
} from './mobility.state-machine';

describe('mobility.state-machine (M5 §9, 순수 함수)', () => {
  it('planned→boarding 합법', () => {
    expect(decideMobilityTransition('planned', 'boarding')).toEqual({
      kind: 'ok',
      to: 'boarding',
    });
  });

  it('boarding→arrived 합법', () => {
    expect(decideMobilityTransition('boarding', 'arrived')).toEqual({
      kind: 'ok',
      to: 'arrived',
    });
  });

  it('planned→failed, boarding→failed 합법(타임아웃/지연)', () => {
    expect(decideMobilityTransition('planned', 'failed').kind).toBe('ok');
    expect(decideMobilityTransition('boarding', 'failed').kind).toBe('ok');
  });

  it('역전이 금지: arrived→boarding, boarding→planned', () => {
    expect(decideMobilityTransition('arrived', 'boarding').kind).toBe('illegal');
    expect(decideMobilityTransition('boarding', 'planned').kind).toBe('illegal');
  });

  it('planned→arrived(도약) 금지', () => {
    expect(decideMobilityTransition('planned', 'arrived').kind).toBe('illegal');
  });

  it('동일 상태 → noop(멱등)', () => {
    expect(decideMobilityTransition('boarding', 'boarding')).toEqual({ kind: 'noop' });
  });

  it('종단 상태: arrived/failed', () => {
    expect(isMobilityTerminal('arrived')).toBe(true);
    expect(isMobilityTerminal('failed')).toBe(true);
    expect(isMobilityTerminal('planned')).toBe(false);
    expect(isMobilityTerminal('boarding')).toBe(false);
  });

  it('전이표가 모든 상태를 정의', () => {
    expect(Object.keys(ALLOWED_MOBILITY_TRANSITIONS).sort()).toEqual([
      'arrived',
      'boarding',
      'failed',
      'planned',
    ]);
  });
});
