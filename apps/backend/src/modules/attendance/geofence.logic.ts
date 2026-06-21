/**
 * 지오펜스 판정 (03_IMPL §M5.6.2) — 순수 함수.
 * 실 DB 는 PostGIS ST_DWithin/ST_Distance(geography) 로 판정하나, 이 환경(DB 없음)에서는
 * haversine 거리(job.geo)로 동등 계산해 단위 테스트 가능하게 한다(T6·T7).
 *
 * 반경(기본 80m) 내부 → geofence_signal=1.0.
 * 경계 근처(반경 ~ 반경+오차버퍼, 기본 +40m)는 부분 점수(0.5)로 GPS 오차를 완충.
 * 외부 → 0.
 */
import { haversine, type Coordinate } from '../job/job.geo';

export interface GeofenceConfig {
  radiusM: number; // 기본 80m (ST_DWithin 반경)
  bufferM: number; // 기본 40m (경계 완충폭)
}

export const DEFAULT_GEOFENCE_CONFIG: GeofenceConfig = {
  radiusM: 80,
  bufferM: 40,
};

export interface GeofenceResult {
  inside: boolean; // 반경 내부 여부(ST_DWithin 대응)
  distanceM: number; // 작업지까지 거리(m)
  signal: number; // 1.0 내부 / 0.5 경계 완충 / 0 외부
}

/**
 * 단말 좌표가 작업지(site) 지오펜스에 들어왔는지 판정한다.
 * - distance <= radius            → inside=true,  signal=1.0
 * - radius < distance <= radius+buffer → inside=false, signal=0.5 (경계 완충)
 * - distance > radius+buffer      → inside=false, signal=0
 */
export function evaluateGeofence(
  site: Coordinate,
  device: Coordinate,
  cfg: GeofenceConfig = DEFAULT_GEOFENCE_CONFIG,
): GeofenceResult {
  const distanceM = haversine(site, device);
  if (distanceM <= cfg.radiusM) {
    return { inside: true, distanceM, signal: 1.0 };
  }
  if (distanceM <= cfg.radiusM + cfg.bufferM) {
    return { inside: false, distanceM, signal: 0.5 };
  }
  return { inside: false, distanceM, signal: 0 };
}
