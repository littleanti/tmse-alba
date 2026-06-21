import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsLatitude,
  IsLongitude,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import {
  JOB_INTENSITIES,
  JOB_LOAD_WEIGHTS,
  JOB_POSTURES,
  JOB_WORK_TYPES,
  type JobIntensity,
  type JobLoadWeight,
  type JobPosture,
  type JobWorkType,
} from '../enums/job.enums';

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/; // HH:mm
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/; // YYYY-MM-DD

/** 좌표 + 주소(작업지/집결지 공용). */
export class CoordinateInputDto {
  @IsLatitude()
  lat!: number;

  @IsLongitude()
  lng!: number;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  address?: string;
}

/**
 * POST /v3/jobs 요청 (03_IMPL §M2.3.1).
 * 필수값/시간 역전/범위/픽업 좌표 누락은 여기서 400 으로 거부(T1~T4).
 * 좌표의 국내 유효성(T5, 422)은 MapProvider 가 서비스에서 판정한다.
 */
export class CreateJobDto {
  @IsString()
  @MaxLength(120)
  title!: string;

  @IsIn(JOB_WORK_TYPES)
  workType!: JobWorkType;

  @IsOptional()
  @IsIn(JOB_INTENSITIES)
  intensity?: JobIntensity;

  @IsOptional()
  @IsIn(JOB_POSTURES)
  posture?: JobPosture;

  @IsOptional()
  @IsIn(JOB_LOAD_WEIGHTS)
  loadWeight?: JobLoadWeight;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsString({ each: true })
  accessibilityTags?: string[];

  /** 일당(원, 세전). > 0 (T3). */
  @IsInt()
  @Min(1)
  wagePerDay!: number;

  @IsString()
  @Matches(DATE_RE, { message: 'workDate must be YYYY-MM-DD' })
  workDate!: string;

  @IsString()
  @Matches(TIME_RE, { message: 'startTime must be HH:mm' })
  startTime!: string;

  @IsString()
  @Matches(TIME_RE, { message: 'endTime must be HH:mm' })
  endTime!: string;

  /** 모집 인원 1~100 (T3, DDL CHECK). */
  @IsInt()
  @Min(1)
  @Max(100)
  headcount!: number;

  @IsObject()
  @ValidateNested()
  @Type(() => CoordinateInputDto)
  site!: CoordinateInputDto;

  @IsOptional()
  @IsBoolean()
  pickupRequired?: boolean;

  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => CoordinateInputDto)
  pickup?: CoordinateInputDto;

  @IsOptional()
  @IsUUID()
  programId?: string | null;

  /** 반복 규칙(S): 스키마 선반영. 본 마일스톤은 보관만. */
  @IsOptional()
  @IsObject()
  recurrenceRule?: Record<string, unknown> | null;
}
