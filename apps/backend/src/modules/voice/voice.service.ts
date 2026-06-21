import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { createHash } from 'crypto';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { NLU_PROVIDER, type NluProvider } from './nlu/nlu.provider';
import { SENIOR_PROFILE_PORT, type SeniorProfilePort } from './senior-profile.port';
import { normalizeDialect } from './nlu/dialect.dictionary';
import { mergeSlots } from './nlu/slot.patterns';
import { emptySlots, type ExtractedSlots } from './nlu/slots.types';
import { CreateVoiceIntentDto } from './dto/create-voice-intent.dto';
import {
  VoiceIntentResponseDto,
  type VoiceIntentRow,
} from './dto/voice-intent-response.dto';

/** 재확인 임계값 (03_IMPL §M3.6). confidence < 0.7 이면 큰 글씨 재확인 흐름. */
export const CONFIDENCE_THRESHOLD = 0.7;

/**
 * VoiceService (03_IMPL §M3.6) — parseVoice 오케스트레이션 + 영속화 + 재확인 결정.
 *
 * - NLU/프로필은 Port 로 주입(NLU_PROVIDER, SENIOR_PROFILE_PORT). Provider 교체와 무관하게 동작.
 * - 핵심 NLU 로직(추출/분류/신뢰도/사투리/머지)은 순수 함수로 분리되어 DB 없이 단위 테스트.
 * - 음성 원본 비저장(§M3.10): 기본 audio_stored=false, audio_ref=null. 동의 시에만 저장 경로 표시.
 * - 로그 마스킹(§M3.10): raw_text 는 구조화 로그에 원문 미기록(해시/길이만).
 */
@Injectable()
export class VoiceService {
  private readonly logger = new Logger(VoiceService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    @Inject(NLU_PROVIDER) private readonly nlu: NluProvider,
    @Inject(SENIOR_PROFILE_PORT) private readonly profiles: SeniorProfilePort,
  ) {}

  /** POST /v3/voice/intents. userId 는 컨트롤러(RBAC, JWT)에서 신뢰. */
  async parseVoice(userId: string, dto: CreateVoiceIntentDto): Promise<VoiceIntentResponseDto> {
    // 재확인 확정 경로: 같은 id 갱신.
    if (dto.confirmIntentId) {
      return this.confirm(userId, dto);
    }

    const rawText = (dto.rawText ?? '').trim();
    if (!rawText) {
      throw new BadRequestException('rawText must not be empty');
    }

    const ctx = await this.profiles.loadNluContext(userId);
    const normalized = normalizeDialect(rawText);
    const result = await this.nlu.parse(normalized, ctx);

    const needsConfirmation = result.confidence < CONFIDENCE_THRESHOLD;
    const audioConsent = dto.audioConsent === true;

    const saved = await this.persistCreate({
      userId,
      rawText, // STT 텍스트만 저장(오디오 원본 아님)
      intentType: result.intentType,
      slots: result.slots,
      confidence: result.confidence,
      needsConfirmation,
      nluProvider: result.provider,
      audioStored: audioConsent, // 동의 시에만 저장 경로 활성
    });

    // 로그 마스킹: 원문 미기록(해시/길이만). FR-A-01 계측(추출 성공/재확인 발생).
    this.logger.log(
      JSON.stringify({
        event: 'voice.intent.created',
        intentType: result.intentType,
        confidence: result.confidence,
        needsConfirmation,
        provider: result.provider,
        rawTextLen: rawText.length,
        rawTextHash: hashText(rawText),
        audioStored: audioConsent,
      }),
    );

    // 생성 이벤트 훅(M9 전 구간 확장; M3 는 생성 이벤트만). 원문 미포함.
    await this.audit.record(
      'voice.intent.created',
      'voice_intent',
      saved.id,
      {
        intentType: result.intentType,
        confidence: result.confidence,
        needsConfirmation,
        provider: result.provider,
        rawTextLen: rawText.length,
        audioStored: audioConsent,
      },
      userId,
    );

    return VoiceIntentResponseDto.from(saved);
  }

  /** 재확인 확정: 선택지 머지 → confidence=1.0, needsConfirmation=false 로 갱신. */
  private async confirm(
    userId: string,
    dto: CreateVoiceIntentDto,
  ): Promise<VoiceIntentResponseDto> {
    const prior = await this.findOwned(dto.confirmIntentId as string, userId); // 없으면 404
    if (!dto.resolvedSlots || typeof dto.resolvedSlots !== 'object') {
      throw new BadRequestException('resolvedSlots is required for confirmation');
    }
    const priorSlots = coerceSlots(prior.extractedSlotsJson);
    const merged = mergeSlots(priorSlots, dto.resolvedSlots);

    const updated = await this.persistUpdate(prior.id, {
      slots: merged,
      confidence: 1.0,
      needsConfirmation: false,
    });

    await this.audit.record(
      'voice.intent.confirmed',
      'voice_intent',
      prior.id,
      { confidence: 1.0, needsConfirmation: false },
      userId,
    );

    return VoiceIntentResponseDto.from(updated);
  }

  // --- 영속화 (DB 없는 환경에서 모킹 가능; 실패는 인메모리 row 로 디그레이드하지 않고 표면화) ---

  private async findOwned(id: string, userId: string): Promise<VoiceIntentRow> {
    const row = (await this.prisma.voiceIntent.findFirst({
      where: { id, userId },
    })) as VoiceIntentRow | null;
    if (!row) {
      throw new NotFoundException('voice intent not found');
    }
    return row;
  }

  private async persistCreate(input: {
    userId: string;
    rawText: string;
    intentType: string;
    slots: ExtractedSlots;
    confidence: number;
    needsConfirmation: boolean;
    nluProvider: string;
    audioStored: boolean;
  }): Promise<VoiceIntentRow> {
    return (await this.prisma.voiceIntent.create({
      data: {
        userId: input.userId,
        rawText: input.rawText,
        intentType: input.intentType,
        extractedSlotsJson: input.slots as unknown as object,
        confidence: input.confidence,
        needsConfirmation: input.needsConfirmation,
        nluProvider: input.nluProvider,
        audioStored: input.audioStored,
        audioRef: null, // 원본은 별도 동의 파이프라인에서만 채움(DB 제약으로 강제)
      },
    })) as VoiceIntentRow;
  }

  private async persistUpdate(
    id: string,
    patch: { slots: ExtractedSlots; confidence: number; needsConfirmation: boolean },
  ): Promise<VoiceIntentRow> {
    return (await this.prisma.voiceIntent.update({
      where: { id },
      data: {
        extractedSlotsJson: patch.slots as unknown as object,
        confidence: patch.confidence,
        needsConfirmation: patch.needsConfirmation,
      },
    })) as VoiceIntentRow;
  }
}

function hashText(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}

function coerceSlots(json: unknown): ExtractedSlots {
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
