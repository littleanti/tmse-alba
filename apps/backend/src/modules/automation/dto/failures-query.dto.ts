import { IsIn, IsOptional, IsString } from 'class-validator';
import { AUTOMATION_FAILURE_TYPES } from '../failure-classifier';

const STATUSES = ['open', 'retrying', 'resolved', 'held', 'escalated'] as const;

/** GET /v3/automation/failures 쿼리 (03_IMPL §M9.4.2). */
export class FailuresQueryDto {
  @IsOptional()
  @IsIn(AUTOMATION_FAILURE_TYPES as readonly string[])
  type?: (typeof AUTOMATION_FAILURE_TYPES)[number];

  @IsOptional()
  @IsIn(STATUSES as readonly string[])
  status?: (typeof STATUSES)[number];

  @IsOptional()
  @IsString()
  groupBy?: string; // 'cause' (기본)
}
