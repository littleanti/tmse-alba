import { IsOptional, IsString, MaxLength } from 'class-validator';

/** POST /v3/jobs/{id}/close 요청(선택 본문) (03_IMPL §M2.3.3). */
export class CloseJobDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  reason?: string;
}
