import type { ExtractedSlots, IntentType } from '../nlu/slots.types';
import { emptySlots } from '../nlu/slots.types';
import { buildConfirmation, type ConfirmationPayload } from '../confirmation.builder';

/** VoiceIntent 영속화 row 의 서비스 내부 표현(Prisma row 와 동일 형태). */
export interface VoiceIntentRow {
  id: string;
  userId: string;
  rawText: string;
  intentType: string;
  extractedSlotsJson: unknown;
  confidence: number | string | { toString(): string };
  needsConfirmation: boolean;
  nluProvider: string;
  audioStored: boolean;
  audioRef: string | null;
  createdAt: Date | string;
}

/**
 * POST /v3/voice/intents 응답 (03_IMPL §M3.4).
 * needsConfirmation=true 이면 confirmation(큰 글씨 선택지 questions) 을 포함한다.
 */
export class VoiceIntentResponseDto {
  id!: string;
  intentType!: IntentType;
  confidence!: number;
  needsConfirmation!: boolean;
  slots!: ExtractedSlots;
  confirmation?: ConfirmationPayload;

  /**
   * row → 응답 변환. needsConfirmation 이면 비어 있는 핵심 슬롯 기준 재확인 페이로드를 덧붙인다.
   */
  static from(row: VoiceIntentRow): VoiceIntentResponseDto {
    const dto = new VoiceIntentResponseDto();
    const slots = normalizeSlots(row.extractedSlotsJson);
    dto.id = row.id;
    dto.intentType = (row.intentType as IntentType) ?? 'unknown';
    dto.confidence = toNumber(row.confidence);
    dto.needsConfirmation = row.needsConfirmation;
    dto.slots = slots;
    if (row.needsConfirmation) {
      dto.confirmation = buildConfirmation(slots);
    }
    return dto;
  }
}

function toNumber(v: number | string | { toString(): string }): number {
  if (typeof v === 'number') return v;
  return Number(v.toString());
}

/** 저장된 JSON 슬롯을 ExtractedSlots 형태로 안전 복원(누락 필드는 빈 슬롯으로 보강). */
function normalizeSlots(json: unknown): ExtractedSlots {
  const base = emptySlots();
  if (!json || typeof json !== 'object') return base;
  const s = json as Partial<ExtractedSlots>;
  return {
    dateTime: { ...base.dateTime, ...(s.dateTime ?? {}) },
    workType: { ...base.workType, ...(s.workType ?? {}) },
    distance: { ...base.distance, ...(s.distance ?? {}) },
    workIntensity: { ...base.workIntensity, ...(s.workIntensity ?? {}) },
    payoutPreference: { ...base.payoutPreference, ...(s.payoutPreference ?? {}) },
  };
}
