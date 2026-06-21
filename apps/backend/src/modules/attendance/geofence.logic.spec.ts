import { evaluateGeofence, DEFAULT_GEOFENCE_CONFIG } from './geofence.logic';
import { haversine, type Coordinate } from '../job/job.geo';

/** site 에서 동쪽으로 대략 distM 미터 떨어진 좌표(경도 이동, 미세 거리에 충분히 정확). */
function eastOf(site: Coordinate, distM: number): Coordinate {
  const metersPerDegLng = 111_320 * Math.cos((site.lat * Math.PI) / 180);
  return { lat: site.lat, lng: site.lng + distM / metersPerDegLng };
}

describe('evaluateGeofence (M5 §6.2, 순수 함수)', () => {
  const site: Coordinate = { lat: 36.46, lng: 127.13 };
  const cfg = DEFAULT_GEOFENCE_CONFIG; // radius 80m, buffer 40m

  it('T6: 반경 내부(50m) → inside=true, signal=1.0', () => {
    const r = evaluateGeofence(site, eastOf(site, 50), cfg);
    expect(r.inside).toBe(true);
    expect(r.signal).toBe(1.0);
    expect(r.distanceM).toBeLessThan(cfg.radiusM);
  });

  it('T6: 동일 좌표 → inside, distance≈0', () => {
    const r = evaluateGeofence(site, site, cfg);
    expect(r.inside).toBe(true);
    expect(r.distanceM).toBeCloseTo(0, 3);
  });

  it('T6/T7: 경계 완충(반경+버퍼 사이, 100m) → inside=false, signal=0.5', () => {
    const r = evaluateGeofence(site, eastOf(site, 100), cfg);
    expect(r.inside).toBe(false);
    expect(r.signal).toBe(0.5);
    expect(r.distanceM).toBeGreaterThan(cfg.radiusM);
    expect(r.distanceM).toBeLessThanOrEqual(cfg.radiusM + cfg.bufferM);
  });

  it('T6: 외부(200m) → inside=false, signal=0', () => {
    const r = evaluateGeofence(site, eastOf(site, 200), cfg);
    expect(r.inside).toBe(false);
    expect(r.signal).toBe(0);
  });

  it('T7: 반경 경계 직전/직후 완충 적용', () => {
    const justInside = evaluateGeofence(site, eastOf(site, 78), cfg);
    const justOutside = evaluateGeofence(site, eastOf(site, 82), cfg);
    expect(justInside.signal).toBe(1.0);
    expect(justOutside.signal).toBe(0.5); // 반경~반경+버퍼 완충
  });

  it('반경+버퍼 경계 직후(125m) → 0', () => {
    const r = evaluateGeofence(site, eastOf(site, 125), cfg);
    expect(r.signal).toBe(0);
  });

  it('반경/버퍼 주입으로 판정이 바뀐다(설정 분리)', () => {
    const tight = evaluateGeofence(site, eastOf(site, 50), { radiusM: 20, bufferM: 10 });
    expect(tight.inside).toBe(false);
    expect(tight.signal).toBe(0); // 50m > 20+10
  });

  it('distanceM 은 haversine 과 일치', () => {
    const device = eastOf(site, 60);
    const r = evaluateGeofence(site, device, cfg);
    expect(r.distanceM).toBeCloseTo(haversine(site, device), 6);
  });
});
