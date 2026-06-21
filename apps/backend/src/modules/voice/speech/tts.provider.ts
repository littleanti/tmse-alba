/**
 * TtsProvider 포트 (03_IMPL §M3.5 / §M3.11).
 * 재확인 프롬프트 음성 합성. 온디바이스 TTS(앱) 우선, 백엔드는 폴백/서버합성용.
 * MVP 는 NoOp 구현으로 시작하고, 발음/속도 품질 이슈 시 Cloud TTS 를 동일 인터페이스 뒤로 주입한다.
 */
export const TTS_PROVIDER = Symbol('TTS_PROVIDER');

export interface TtsResult {
  audioRef: string;
}

export interface TtsProvider {
  synthesize(text: string, opts?: { locale?: string; rate?: number }): Promise<TtsResult>;
}
