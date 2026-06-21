import { IsOptional, IsString, MaxLength } from 'class-validator';

/** POST /v3/applications/{id}/confirm 요청 (03_IMPL §M4.4.3). 자동 확정 전환. */
export class ConfirmDto {
  @IsOptional()
  @IsString()
  @MaxLength(40)
  reason?: string;
}
