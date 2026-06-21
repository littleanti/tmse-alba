import { ALLOWED_TRANSITIONS, decideTransition, isTerminal } from './job.state-machine';
import type { JobStatus } from './enums/job.enums';

describe('job.state-machine (순수 함수)', () => {
  it('합법 전이: open→matching→filled→done', () => {
    expect(decideTransition('open', 'matching')).toEqual({ kind: 'ok', to: 'matching' });
    expect(decideTransition('matching', 'filled')).toEqual({ kind: 'ok', to: 'filled' });
    expect(decideTransition('filled', 'done')).toEqual({ kind: 'ok', to: 'done' });
  });

  it('임의 시점 cancelled 허용(open/matching/filled)', () => {
    for (const from of ['open', 'matching', 'filled'] as JobStatus[]) {
      expect(decideTransition(from, 'cancelled')).toEqual({ kind: 'ok', to: 'cancelled' });
    }
  });

  it('동일 상태는 멱등(noop) (T9)', () => {
    expect(decideTransition('cancelled', 'cancelled')).toEqual({ kind: 'noop' });
    expect(decideTransition('done', 'done')).toEqual({ kind: 'noop' });
    expect(decideTransition('open', 'open')).toEqual({ kind: 'noop' });
  });

  it('불법 전이 거부 (T10): done→matching, 단계 건너뛰기', () => {
    expect(decideTransition('done', 'matching')).toEqual({
      kind: 'illegal',
      from: 'done',
      to: 'matching',
    });
    expect(decideTransition('open', 'filled').kind).toBe('illegal');
    expect(decideTransition('open', 'done').kind).toBe('illegal');
    expect(decideTransition('cancelled', 'open').kind).toBe('illegal');
  });

  it('종단 상태 판정', () => {
    expect(isTerminal('done')).toBe(true);
    expect(isTerminal('cancelled')).toBe(true);
    expect(isTerminal('open')).toBe(false);
    expect(isTerminal('matching')).toBe(false);
    expect(isTerminal('filled')).toBe(false);
  });

  it('전이표는 명세대로', () => {
    expect(ALLOWED_TRANSITIONS.open).toEqual(['matching', 'cancelled']);
    expect(ALLOWED_TRANSITIONS.matching).toEqual(['filled', 'cancelled']);
    expect(ALLOWED_TRANSITIONS.filled).toEqual(['done', 'cancelled']);
    expect(ALLOWED_TRANSITIONS.done).toEqual([]);
    expect(ALLOWED_TRANSITIONS.cancelled).toEqual([]);
  });
});
