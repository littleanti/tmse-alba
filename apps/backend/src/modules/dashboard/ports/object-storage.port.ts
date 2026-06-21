/**
 * ObjectStoragePort (03_IMPL §M8.6/§M8.9) — 리포트 파일 보관 추상화.
 * MVP: LocalObjectStorage(인메모리/로컬). 실연동: 클라우드 오브젝트 스토리지 어댑터 교체.
 * 비즈니스 로직(리포트 생성)은 어댑터 교체에 영향받지 않는다.
 */
export const OBJECT_STORAGE_PORT = Symbol('OBJECT_STORAGE_PORT');

export interface ObjectStoragePort {
  put(path: string, body: Buffer, contentType: string): Promise<void>;
  /** 서명 URL 반환(ttlSeconds 후 만료). Mock 은 결정적 서명 쿼리를 부여한다. */
  signedUrl(path: string, ttlSeconds: number): Promise<string>;
  /** 보관된 객체 조회(테스트/다운로드 폴백). */
  get(path: string): Promise<{ body: Buffer; contentType: string } | null>;
}
