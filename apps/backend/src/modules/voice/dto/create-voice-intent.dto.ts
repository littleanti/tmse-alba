import {
  IsBoolean,
  IsIn,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';
import type { ResolvedSlots } from '../nlu/slot.patterns';

/**
 * POST /v3/voice/intents 요청 (03_IMPL §M3.4).
 * 두 가지 모드를 한 엔드포인트로 처리한다:
 *  1) 1차 접수: rawText 로 의도/슬롯 추출.
 *  2) 재확인 확정: confirmIntentId + resolvedSlots 로 기존 의도 갱신(동일 id).
 * rawText 누락/공백은 400. resolvedSlots 형식 오류도 400(class-validator + 서비스 검증).
 */
export class CreateVoiceIntentDto {
  /** STT 결과 텍스트(음성 원본 아님). 1차 접수에서 필수. */
  @IsString()
  @MinLength(1, { message: 'rawText must not be empty' })
  @MaxLength(500)
  rawText!: string;

  /** 품질개선 동의 — true 일 때만 원본 저장 경로(audio_stored=true) 활성. 기본 false. */
  @IsOptional()
  @IsBoolean()
  audioConsent?: boolean;

  /** 재확인 확정 모드: 갱신 대상 VoiceIntent id(본인 소유). */
  @IsOptional()
  @IsUUID()
  confirmIntentId?: string;

  /** 재확인 확정 모드: 사용자가 큰 글씨 선택지로 고른 부분 슬롯값. */
  @IsOptional()
  @IsObject()
  resolvedSlots?: ResolvedSlots;
}

export const VOICE_INTENT_TYPES_FOR_DOC = [
  'job_search',
  'check_schedule',
  'check_payout',
  'unknown',
] as const;

/** 별도 STT 폴백 트리거(앱 온디바이스 실패 시). 본 MVP 는 미사용이나 계약 고정용. */
export class TranscribeFallbackDto {
  @IsString()
  audioRef!: string;

  @IsOptional()
  @IsIn(['ko-KR'])
  locale?: string;
}
