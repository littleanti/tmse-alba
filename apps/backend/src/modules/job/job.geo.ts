/**
 * 좌표/거리 순수 함수 (03_IMPL §M2 / 00_BUILD_CONTEXT §5).
 * DB·외부 의존성 없이 단위 테스트 가능하도록 서비스에서 분리한다.
 * M4(거리/지오펜스)·M5 에서 재사용한다.
 */

export interface Coordinate {
  lat: number;
  lng: number;
}

/** 한국(육지·근해) 위경도 대략 경계. StubMapProvider 의 국내 유효성 판정에 사용. */
export const KOREA_BOUNDS = {
  latMin: 33.0,
  latMax: 39.0,
  lngMin: 124.0,
  lngMax: 132.0,
} as const;

export interface CoordValidation {
  valid: boolean;
  reason?: string;
}

/**
 * 좌표 유효성 검증(순수 함수).
 * 1) lat/lng 가 유한 숫자이고 전 지구 범위(±90/±180) 내인지.
 * 2) 국내 서비스 영역(KOREA_BOUNDS) 내인지.
 * StubMapProvider 가 이 함수를 위임 호출한다.
 */
export function validateCoords(c: Coordinate): CoordValidation {
  if (!c || !Number.isFinite(c.lat) || !Number.isFinite(c.lng)) {
    return { valid: false, reason: '좌표(lat/lng)가 숫자가 아닙니다' };
  }
  if (c.lat < -90 || c.lat > 90 || c.lng < -180 || c.lng > 180) {
    return { valid: false, reason: '좌표가 전 지구 범위를 벗어났습니다' };
  }
  const { latMin, latMax, lngMin, lngMax } = KOREA_BOUNDS;
  if (c.lat < latMin || c.lat > latMax || c.lng < lngMin || c.lng > lngMax) {
    return { valid: false, reason: '서비스 영역(국내) 밖 좌표입니다' };
  }
  return { valid: true };
}

const EARTH_RADIUS_M = 6_371_000;
const toRad = (deg: number): number => (deg * Math.PI) / 180;

/**
 * 두 좌표 간 대권 거리(미터). Haversine.
 * M4 매칭 거리/M5 지오펜스 계산에서 재사용한다.
 */
export function haversine(a: Coordinate, b: Coordinate): number {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * geography(Point,4326) 생성 SQL 표현식(경도가 먼저).
 * 실 DB 적용 시 site_geog/pickup_geog 동기화에 사용한다.
 */
export function makePointSql(c: Coordinate): string {
  return `ST_SetSRID(ST_MakePoint(${c.lng}, ${c.lat}), 4326)::geography`;
}
