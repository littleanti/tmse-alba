import {
  DEFAULT_MAX_DISTANCE_M,
  resolveCriteria,
  resolveRelativeDay,
} from './criteria-resolver';
import { emptySlots } from '../../voice/nlu/slots.types';

const BASE = new Date('2026-06-17T00:00:00Z');

describe('criteria-resolver (M4 §4.1, 순수 함수)', () => {
  describe('resolveRelativeDay', () => {
    it('today/tomorrow/day_after_tomorrow 오프셋', () => {
      expect(resolveRelativeDay('today', BASE)).toBe('2026-06-17');
      expect(resolveRelativeDay('tomorrow', BASE)).toBe('2026-06-18');
      expect(resolveRelativeDay('day_after_tomorrow', BASE)).toBe('2026-06-19');
    });
    it('null → null', () => {
      expect(resolveRelativeDay(null, BASE)).toBeNull();
    });
  });

  describe('우선순위 override > slot > default', () => {
    it('criteria override 가 슬롯/기본을 덮어쓴다', () => {
      const slots = emptySlots();
      slots.dateTime.relativeDay = 'tomorrow';
      slots.dateTime.timeOfDay = 'afternoon';
      slots.workType.code = 'cleaning';

      const r = resolveCriteria({
        override: {
          work_date: '2026-07-01',
          time_window: 'morning',
          work_types: ['harvest'],
          max_distance_m: 5000,
        },
        slots,
        baseDate: BASE,
      });
      expect(r.workDate).toBe('2026-07-01');
      expect(r.timeWindow).toBe('morning');
      expect(r.workTypes).toEqual(['harvest']);
      expect(r.maxDistanceM).toBe(5000);
    });

    it('override 없으면 슬롯 값 사용(tomorrow/afternoon/cleaning)', () => {
      const slots = emptySlots();
      slots.dateTime.relativeDay = 'tomorrow';
      slots.dateTime.timeOfDay = 'afternoon';
      slots.workType.code = 'cleaning';

      const r = resolveCriteria({ slots, baseDate: BASE });
      expect(r.workDate).toBe('2026-06-18');
      expect(r.timeWindow).toBe('afternoon');
      expect(r.workTypes).toEqual(['cleaning']);
      expect(r.maxDistanceM).toBe(DEFAULT_MAX_DISTANCE_M);
    });

    it('슬롯/override 모두 없으면 baseDate(오늘)·any 폴백', () => {
      const r = resolveCriteria({ baseDate: BASE });
      expect(r.workDate).toBe('2026-06-17');
      expect(r.timeWindow).toBe('any');
      expect(r.workTypes).toEqual([]);
    });

    it('프로필 avoidWorkTypes 와 mobilityPreference 반영', () => {
      const r = resolveCriteria({
        defaults: { avoidWorkTypes: ['harvest'], mobilityPreference: 'pickup_required' },
        baseDate: BASE,
      });
      expect(r.avoidWorkTypes).toEqual(['harvest']);
      expect(r.needsPickup).toBe(true);
    });

    it('evening 슬롯은 afternoon 으로 흡수', () => {
      const slots = emptySlots();
      slots.dateTime.timeOfDay = 'evening';
      const r = resolveCriteria({ slots, baseDate: BASE });
      expect(r.timeWindow).toBe('afternoon');
    });
  });
});
