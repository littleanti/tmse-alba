import { haversine, makePointSql, validateCoords, KOREA_BOUNDS } from './job.geo';

describe('job.geo (순수 함수)', () => {
  describe('validateCoords', () => {
    it('국내 정상 좌표는 valid', () => {
      expect(validateCoords({ lat: 36.1234, lng: 127.5678 })).toEqual({ valid: true });
    });

    it('국내 범위 밖(해외) 좌표 거부 (T5)', () => {
      const r = validateCoords({ lat: 48.8566, lng: 2.3522 }); // Paris
      expect(r.valid).toBe(false);
      expect(r.reason).toContain('서비스 영역');
    });

    it('전 지구 범위 밖 좌표 거부', () => {
      expect(validateCoords({ lat: 200, lng: 0 }).valid).toBe(false);
      expect(validateCoords({ lat: 0, lng: 500 }).valid).toBe(false);
    });

    it('NaN/Infinity 거부', () => {
      expect(validateCoords({ lat: NaN, lng: 127 }).valid).toBe(false);
      expect(validateCoords({ lat: 36, lng: Infinity }).valid).toBe(false);
    });

    it('국내 경계값(포함)은 valid', () => {
      expect(
        validateCoords({ lat: KOREA_BOUNDS.latMin, lng: KOREA_BOUNDS.lngMin }).valid,
      ).toBe(true);
      expect(
        validateCoords({ lat: KOREA_BOUNDS.latMax, lng: KOREA_BOUNDS.lngMax }).valid,
      ).toBe(true);
    });
  });

  describe('haversine', () => {
    it('동일 좌표는 0m', () => {
      expect(haversine({ lat: 36, lng: 127 }, { lat: 36, lng: 127 })).toBeCloseTo(0, 5);
    });

    it('위도 1도 차이는 약 111km', () => {
      const d = haversine({ lat: 36, lng: 127 }, { lat: 37, lng: 127 });
      expect(d).toBeGreaterThan(110_000);
      expect(d).toBeLessThan(112_000);
    });
  });

  describe('makePointSql', () => {
    it('경도가 먼저(lng, lat) 순서로 생성', () => {
      expect(makePointSql({ lat: 36.1, lng: 127.5 })).toBe(
        'ST_SetSRID(ST_MakePoint(127.5, 36.1), 4326)::geography',
      );
    });
  });
});
