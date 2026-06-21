import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { JOB_WORK_TYPES, type JobWorkType } from '../../job/enums/job.enums';
import { TIME_WINDOWS, type TimeWindow } from '../enums/match.enums';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/; // YYYY-MM-DD

/** auto-search 조건(슬롯 override). voice_intent_id 슬롯을 덮어쓴다(03_IMPL §M4.4.1). */
export class AutoSearchCriteriaDto {
  @IsOptional()
  @IsString()
  @Matches(DATE_RE, { message: 'work_date must be YYYY-MM-DD' })
  work_date?: string;

  @IsOptional()
  @IsIn(TIME_WINDOWS)
  time_window?: TimeWindow;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsIn(JOB_WORK_TYPES, { each: true })
  work_types?: JobWorkType[];

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100_000)
  max_distance_m?: number;

  @IsOptional()
  @IsBoolean()
  needs_pickup?: boolean;

  @IsOptional()
  @IsBoolean()
  avoid_heavy_lift?: boolean;
}

/**
 * POST /v3/match/auto-search 요청 (03_IMPL §M4.4.1).
 * voice_intent_id 있으면 그 슬롯을 기준값으로, criteria 는 override.
 * 둘 다 없으면 SeniorProfile 기본 선호로 폴백.
 */
export class AutoSearchDto {
  @IsOptional()
  @IsUUID()
  voice_intent_id?: string;

  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => AutoSearchCriteriaDto)
  criteria?: AutoSearchCriteriaDto;

  /** 상위 컷 개수(1~3). 기본 2. */
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(3)
  limit?: number;
}
