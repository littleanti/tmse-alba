import {
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { BOARDING_METHODS, type BoardingMethod } from '../enums/mobility.enums';

export class GeoDto {
  @IsNumber()
  @Min(-90)
  @Max(90)
  lat!: number;

  @IsNumber()
  @Min(-180)
  @Max(180)
  lng!: number;
}

/** POST /v3/boarding-events 요청 (03_IMPL §M5.4.2). */
export class CreateBoardingEventDto {
  @IsString()
  @IsNotEmpty()
  boardingToken!: string;

  @IsIn(BOARDING_METHODS as readonly string[])
  method!: BoardingMethod;

  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => GeoDto)
  geo?: GeoDto;

  @IsOptional()
  @IsString()
  clientEventTime?: string;
}
