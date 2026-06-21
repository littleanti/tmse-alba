import {
  hasCapacity,
  isAvoidedWorkType,
  timeRangesOverlap,
  toMinutes,
  withinDistance,
} from './hard-filter.logic';

describe('hard-filter.logic (M4 §6, 순수 함수)', () => {
  describe('toMinutes', () => {
    it('HH:mm → 분', () => {
      expect(toMinutes('00:00')).toBe(0);
      expect(toMinutes('07:30')).toBe(450);
      expect(toMinutes('23:59')).toBe(1439);
    });
  });

  describe('timeRangesOverlap (T3·T4)', () => {
    it('T3: 07:00–12:00 과 11:00–15:00 은 겹침', () => {
      expect(timeRangesOverlap('11:00', '15:00', '07:00', '12:00')).toBe(true);
    });
    it('T4: 07:00–12:00 과 12:00–16:00 은 겹치지 않음(경계 접촉)', () => {
      expect(timeRangesOverlap('12:00', '16:00', '07:00', '12:00')).toBe(false);
    });
    it('완전 분리는 겹치지 않음', () => {
      expect(timeRangesOverlap('09:00', '10:00', '13:00', '14:00')).toBe(false);
    });
    it('포함 관계는 겹침', () => {
      expect(timeRangesOverlap('08:00', '09:00', '07:00', '12:00')).toBe(true);
    });
  });

  describe('withinDistance (T1 거리 경계)', () => {
    it('경계 이내(=max) 포함', () => {
      expect(withinDistance(8000, 8000)).toBe(true);
    });
    it('경계 -1m 포함', () => {
      expect(withinDistance(7999, 8000)).toBe(true);
    });
    it('경계 +1m 제외', () => {
      expect(withinDistance(8001, 8000)).toBe(false);
    });
  });

  describe('isAvoidedWorkType (T5)', () => {
    it('회피 목록에 있으면 차단', () => {
      expect(isAvoidedWorkType('harvest', ['harvest'])).toBe(true);
    });
    it('없으면 통과', () => {
      expect(isAvoidedWorkType('cleaning', ['harvest'])).toBe(false);
    });
  });

  describe('hasCapacity', () => {
    it('confirmed < headcount → 여석 있음', () => {
      expect(hasCapacity(2, 3)).toBe(true);
    });
    it('confirmed == headcount → 마감', () => {
      expect(hasCapacity(3, 3)).toBe(false);
    });
  });
});
