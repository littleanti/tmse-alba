import { Injectable } from '@nestjs/common';
import type { NluContext, NluProvider, NluResult } from './nlu.provider';
import { classifyIntent, computeConfidence, extractSlots } from './slot.patterns';

/**
 * RuleBasedNluProvider (03_IMPL §M3.6) — 사전 + 정규식 1차 구현.
 * 입력 텍스트는 호출부(VoiceService)가 normalizeDialect 로 정규화한 뒤 전달한다.
 * 모든 핵심 로직은 slot.patterns 순수 함수에 위임하므로 Provider 자체는 얇은 어댑터다.
 */
@Injectable()
export class RuleBasedNluProvider implements NluProvider {
  async parse(normalizedText: string, ctx: NluContext): Promise<NluResult> {
    const slots = extractSlots(normalizedText, ctx);
    const intentType = classifyIntent(normalizedText, slots);
    const confidence = computeConfidence(slots, intentType);
    return { intentType, slots, confidence, provider: 'rule_based' };
  }
}
