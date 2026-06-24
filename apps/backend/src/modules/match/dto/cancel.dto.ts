import { IsOptional, IsString, MaxLength } from 'class-validator';

/**
 * POST /v3/applications/{id}/cancel 요청 (시니어 본인 신청 취소).
 * reason 은 카테고리('sick'|'family'|'transport'|'other') 또는 자유 텍스트(선택).
 * 상태머신상 cancelReason 코드는 항상 'senior_cancel' 로 기록하고, 본 텍스트는 감사 payload 메모로만 남긴다.
 */
export class CancelApplicationDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  reason?: string;
}
