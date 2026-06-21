import { Injectable } from '@nestjs/common';
import type { SttProvider, SttResult } from './stt.provider';

/**
 * NoOpSttProvider (03_IMPL §M3.11) — MVP Mock.
 * 백엔드는 기본적으로 STT 를 수행하지 않는다(앱 온디바이스 STT 가 텍스트를 전달).
 * 폴백 호출이 들어와도 빈 텍스트/0 신뢰도를 반환해 Cloud 미연동을 격리한다.
 */
@Injectable()
export class NoOpSttProvider implements SttProvider {
  async transcribe(_audioRef: string, _opts?: { locale?: string }): Promise<SttResult> {
    return { text: '', confidence: 0 };
  }
}
