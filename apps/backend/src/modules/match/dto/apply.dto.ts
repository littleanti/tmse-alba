import { IsOptional, IsUUID } from 'class-validator';

/** POST /v3/jobs/{id}/apply 요청 (03_IMPL §M4.4.2). 추천 수락 → 신청. */
export class ApplyDto {
  @IsOptional()
  @IsUUID()
  recommendation_id?: string;
}
