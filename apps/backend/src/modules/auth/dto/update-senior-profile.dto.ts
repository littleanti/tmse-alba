import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsLatitude,
  IsLongitude,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export class TimeWindowDto {
  @IsIn(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'])
  day!: string;

  @IsString()
  @Matches(TIME_RE, { message: 'from must be HH:mm' })
  from!: string;

  @IsString()
  @Matches(TIME_RE, { message: 'to must be HH:mm' })
  to!: string;
}

export class AccessibilityNeedsDto {
  @IsOptional()
  @IsBoolean()
  largeTouch?: boolean;

  @IsOptional()
  @IsBoolean()
  highContrast?: boolean;

  @IsOptional()
  @IsBoolean()
  talkback?: boolean;
}

/** PUT /v3/me/senior-profile 요청 (03_IMPL §M1.4.4). */
export class UpdateSeniorProfileDto {
  @IsOptional()
  @IsLatitude()
  homeLat?: number;

  @IsOptional()
  @IsLongitude()
  homeLng?: number;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => TimeWindowDto)
  preferredTimeWindows?: TimeWindowDto[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  avoidWorkTypes?: string[];

  @IsOptional()
  @IsIn(['walk', 'pickup_required', 'pickup_ok'])
  mobilityPreference?: string;

  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => AccessibilityNeedsDto)
  accessibilityNeeds?: AccessibilityNeedsDto;

  /** 글꼴 배율 1.0~2.0 (DDL CHECK). */
  @IsOptional()
  @Min(1.0)
  @Max(2.0)
  fontScale?: number;

  @IsOptional()
  @IsBoolean()
  ttsEnabled?: boolean;
}
