import { Injectable } from '@nestjs/common';
import type { TtsProvider, TtsResult } from './tts.provider';

/**
 * NoOpTtsProvider (03_IMPL §M3.11) — MVP Mock.
 * 백엔드는 기본적으로 TTS 를 합성하지 않는다(앱 온디바이스 TTS 가 ttsPrompt 텍스트를 읽음).
 * 서버 합성 폴백 호출 시 빈 audioRef 를 반환해 Cloud 미연동을 격리한다.
 */
@Injectable()
export class NoOpTtsProvider implements TtsProvider {
  async synthesize(_text: string, _opts?: { locale?: string; rate?: number }): Promise<TtsResult> {
    return { audioRef: '' };
  }
}
