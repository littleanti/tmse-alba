import {
  dayPeriod,
  monthPeriod,
  quarterPeriod,
  withinPeriod,
  periodKey,
} from './period';

/** 기간 경계 귀속 (03_IMPL §M8.11 "월 경계 데이터 분류"). */
describe('period', () => {
  it('monthPeriod 는 [1일 00:00, 익월 1일 00:00) 반열림', () => {
    const p = monthPeriod(2026, 6);
    expect(p.start.toISOString()).toBe('2026-06-01T00:00:00.000Z');
    expect(p.end.toISOString()).toBe('2026-07-01T00:00:00.000Z');
  });

  it('말일 23:59 는 해당 월에 귀속, 익월 00:00 은 제외', () => {
    const june = monthPeriod(2026, 6);
    const lastMoment = new Date('2026-06-30T23:59:59.000Z');
    const nextMonthStart = new Date('2026-07-01T00:00:00.000Z');
    expect(withinPeriod(lastMoment, june)).toBe(true);
    expect(withinPeriod(nextMonthStart, june)).toBe(false);

    const july = monthPeriod(2026, 7);
    expect(withinPeriod(nextMonthStart, july)).toBe(true);
  });

  it('dayPeriod 는 하루 반열림 구간', () => {
    const d = dayPeriod(new Date('2026-06-17T13:00:00Z'), 'daily');
    expect(d.start.toISOString()).toBe('2026-06-17T00:00:00.000Z');
    expect(d.end.toISOString()).toBe('2026-06-18T00:00:00.000Z');
  });

  it('quarterPeriod Q2 = 4~6월', () => {
    const q = quarterPeriod(2026, 2);
    expect(q.start.toISOString()).toBe('2026-04-01T00:00:00.000Z');
    expect(q.end.toISOString()).toBe('2026-07-01T00:00:00.000Z');
  });

  it('periodKey: monthly=YYYY-MM, quarterly=YYYY-Q#, daily=YYYY-MM-DD', () => {
    expect(periodKey(monthPeriod(2026, 6))).toBe('2026-06');
    expect(periodKey(quarterPeriod(2026, 2))).toBe('2026-Q2');
    expect(periodKey(dayPeriod(new Date('2026-06-17T00:00:00Z')))).toBe('2026-06-17');
  });
});
