import { Injectable } from '@nestjs/common';
import { validateCoords, type Coordinate } from '../job.geo';
import type { CoordinateCheck, MapProvider } from './map.provider';

/**
 * StubMapProvider (03_IMPL §M2.7) — MVP 지도 어댑터.
 * 좌표 직접 입력만 받아 국내 위경도 범위 유효성만 검증한다(순수 함수 validateCoords 위임).
 * geocode(주소→좌표)는 MVP 미지원이며 호출 경로가 없으므로 throw 한다.
 * 실연동 시 NaverMapProvider 로 MAP_PROVIDER 토큰 교체(비즈니스 로직 무변경).
 */
@Injectable()
export class StubMapProvider implements MapProvider {
  validateCoordinate(c: Coordinate): Promise<CoordinateCheck> {
    return Promise.resolve(validateCoords(c));
  }

  geocode(_address: string): Promise<Coordinate> {
    return Promise.reject(
      new Error('StubMapProvider.geocode 미지원 — MVP 는 좌표 직접 입력만 받습니다'),
    );
  }
}
