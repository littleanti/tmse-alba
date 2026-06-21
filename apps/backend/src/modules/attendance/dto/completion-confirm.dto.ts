import { IsBoolean, IsOptional, IsString, MaxLength } from 'class-validator';

/** POST /v3/applications/{id}/completion-confirm 요청 (03_IMPL §M5.4.4). 구인자 전자확인. */
export class CompletionConfirmDto {
  @IsBoolean()
  confirmed!: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  note?: string;

  @IsOptional()
  @IsString()
  clientEventTime?: string;
}
