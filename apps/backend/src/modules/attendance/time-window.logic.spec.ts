import {
  hhmmToMinutes,
  dateToMinutesOfDay,
  timeWindowSignal,
  DEFAULT_TIME_WINDOW_CONFIG,
} from './time-window.logic';

describe('time-window.logic (M5 §6.3, 순수 함수)', () => {
  describe('hhmmToMinutes', () => {
    it('정상 변환', () => {
      expect(hhmmToMinutes('00:00')).toBe(0);
      expect(hhmmToMinutes('08:30')).toBe(8 * 60 + 30);
      expect(hhmmToMinutes('23:59')).toBe(23 * 60 + 59);
    });
    it('형식/범위 오류 → NaN', () => {
      expect(hhmmToMinutes('8:30')).toBeNaN();
      expect(hhmmToMinutes('24:00')).toBeNaN();
      expect(hhmmToMinutes('12:60')).toBeNaN();
      expect(hhmmToMinutes('abc')).toBeNaN();
    });
  });

  describe('dateToMinutesOfDay', () => {
    it('UTC 시각의 분 환산', () => {
      expect(dateToMinutesOfDay(new Date('2026-06-18T08:02:00Z'))).toBe(8 * 60 + 2);
    });
  });

  describe('timeWindowSignal (T8)', () => {
    const cfg = DEFAULT_TIME_WINDOW_CONFIG; // grace 30분
    const start = 8 * 60; // 08:00
    const end = 17 * 60; // 17:00

    it('윈도우 내부 → 1.0', () => {
      expect(timeWindowSignal(8 * 60 + 30, start, end, cfg)).toBe(1.0);
      expect(timeWindowSignal(start, start, end, cfg)).toBe(1.0);
      expect(timeWindowSignal(end, start, end, cfg)).toBe(1.0);
    });

    it('경계 밖 grace 이내 → 선형 감쇠', () => {
      // start 15분 전 → 1 - 15/30 = 0.5
      expect(timeWindowSignal(start - 15, start, end, cfg)).toBeCloseTo(0.5, 6);
      // end 6분 후 → 1 - 6/30 = 0.8
      expect(timeWindowSignal(end + 6, start, end, cfg)).toBeCloseTo(0.8, 6);
    });

    it('grace 정확히 끝 → 0', () => {
      expect(timeWindowSignal(start - 30, start, end, cfg)).toBe(0);
    });

    it('완전 이탈(grace 초과) → 0', () => {
      expect(timeWindowSignal(start - 60, start, end, cfg)).toBe(0);
      expect(timeWindowSignal(end + 120, start, end, cfg)).toBe(0);
    });

    it('grace 주입으로 감쇠 폭이 달라진다(설정 분리)', () => {
      // grace 60분: start 15분 전 → 1 - 15/60 = 0.75
      expect(timeWindowSignal(start - 15, start, end, { graceMin: 60 })).toBeCloseTo(0.75, 6);
    });

    it('NaN 입력 → 0', () => {
      expect(timeWindowSignal(NaN, start, end, cfg)).toBe(0);
      expect(timeWindowSignal(start, NaN, end, cfg)).toBe(0);
    });
  });
});
