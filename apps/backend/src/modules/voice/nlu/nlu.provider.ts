/**
 * NluProvider 포트 (03_IMPL §M3.5).
 * NLU 의존은 이 Port 로만 주입한다. 규칙기반(사전+정규식) 1차 구현으로 시작하고,
 * 정확도 PoC 후 클라우드 NLU 를 동일 인터페이스 뒤로 교체/혼합한다.
 * 슬롯 스키마와 재확인 계약은 Provider 교체와 무관하게 고정된다.
 */
import type { ExtractedSlots, IntentType, NluProviderName } from './slots.types';

/** SeniorProfile(M1 소유)에서 read-only 로 주입되는 NLU 컨텍스트. */
export interface NluContext {
  homeLat: number | null;
  homeLng: number | null;
  preferredTimeWindows: string[];
  avoidWorkTypes: string[];
}

export interface NluResult {
  intentType: IntentType;
  slots: ExtractedSlots;
  confidence: number; // 0..1
  provider: NluProviderName;
}

export const NLU_PROVIDER = Symbol('NLU_PROVIDER');

export interface NluProvider {
  parse(normalizedText: string, ctx: NluContext): Promise<NluResult>;
}
