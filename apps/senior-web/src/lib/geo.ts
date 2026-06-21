/**
 * Geolocation API 래퍼 (시니어 PWA, 도착/출근 좌표 수집).
 *
 * - navigator.geolocation 으로 1회 좌표를 받아 도착 POST(recordArrival 데모) /
 *   출근 attendance-event(method=gps|qr) 의 geo 로 사용한다.
 * - 권한 거부/미지원/타임아웃은 시니어가 이해할 한국어 메시지로 변환한다.
 * - 백엔드는 lat/lng 만 받으므로 정밀 좌표만 추려서 반환한다(00_BUILD_CONTEXT §2).
 */

export interface Coords {
  lat: number;
  lng: number;
  /** 위치 정확도(m). 표시·신호 보조용(서버 전송 안 함). */
  accuracyM?: number;
}

export class GeoError extends Error {
  constructor(
    message: string,
    readonly code: 'unsupported' | 'denied' | 'unavailable' | 'timeout',
  ) {
    super(message);
    this.name = 'GeoError';
  }
}

/** 현재 위치 1회 측정. 미지원/거부/타임아웃은 GeoError 로 정규화. */
export function getCurrentCoords(timeoutMs = 10_000): Promise<Coords> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(new GeoError('이 기기에서는 위치를 사용할 수 없습니다.', 'unsupported'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracyM: pos.coords.accuracy,
        });
      },
      (err) => {
        switch (err.code) {
          case err.PERMISSION_DENIED:
            reject(new GeoError('위치 권한이 거부되었습니다. 권한을 허용해 주세요.', 'denied'));
            break;
          case err.POSITION_UNAVAILABLE:
            reject(new GeoError('현재 위치를 확인할 수 없습니다. 잠시 후 다시 시도해 주세요.', 'unavailable'));
            break;
          default:
            reject(new GeoError('위치 확인이 지연되고 있습니다. 다시 시도해 주세요.', 'timeout'));
        }
      },
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 0 },
    );
  });
}
