/**
 * MapProvider 포트 (03_IMPL §M2.4.1 / §M2.7).
 * Naver Map 좌표 처리(주소→좌표 변환, 좌표 유효성)를 인터페이스 뒤로 격리한다.
 * MVP 는 StubMapProvider(좌표 직접 입력/유효성만) 주입. 실연동 시 NaverMapProvider 로 교체.
 */
import type { Coordinate } from '../job.geo';

export type { Coordinate };

export interface CoordinateCheck {
  valid: boolean;
  reason?: string;
}

export interface MapProvider {
  /** 좌표가 서비스 영역(국내) 내 유효한지 검증. 실패 시 호출부에서 422. */
  validateCoordinate(c: Coordinate): Promise<CoordinateCheck>;
  /** 주소 → 좌표 (후속 실연동. MVP stub 은 미구현/throw). */
  geocode(address: string): Promise<Coordinate>;
}

export const MAP_PROVIDER = Symbol('MAP_PROVIDER');
