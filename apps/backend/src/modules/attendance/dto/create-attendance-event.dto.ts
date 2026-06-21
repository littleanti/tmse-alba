import {
  IsIn,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { GeoDto } from '../../mobility/dto/create-boarding-event.dto';
import {
  ATTENDANCE_METHODS,
  ATTENDANCE_TYPES,
  type AttendanceMethod,
  type AttendanceType,
} from '../../mobility/enums/mobility.enums';

/** POST /v3/attendance-events 요청 (03_IMPL §M5.4.3). */
export class CreateAttendanceEventDto {
  @IsUUID()
  applicationId!: string;

  @IsIn(ATTENDANCE_TYPES as readonly string[])
  type!: AttendanceType;

  @IsIn(ATTENDANCE_METHODS as readonly string[])
  method!: AttendanceMethod;

  /** 작업지 QR 출근용 토큰(method=qr 일 때). */
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  siteToken?: string;

  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => GeoDto)
  geo?: GeoDto;

  @IsOptional()
  @IsString()
  clientEventTime?: string;
}
