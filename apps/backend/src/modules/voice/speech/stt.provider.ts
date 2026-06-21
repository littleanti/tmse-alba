/**
 * SttProvider 포트 (03_IMPL §M3.5 / §M3.11).
 * 온디바이스 STT(앱) 우선. 백엔드는 앱이 온디바이스로 실패/저신뢰일 때만 Cloud STT 폴백을 호출한다.
 * MVP 는 NoOp 구현으로 시작하고, 사투리·소음 정확도 PoC 후 동일 인터페이스 뒤로 Cloud STT 를 주입한다.
 */
export const STT_PROVIDER = Symbol('STT_PROVIDER');

export interface SttResult {
  text: string;
  confidence: number;
}

export interface SttProvider {
  transcribe(audioRef: string, opts?: { locale?: string }): Promise<SttResult>;
}
