import {
  IsIn,
  IsLatitude,
  IsLongitude,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

/** PUT /v3/me/employer-profile 요청. EmployerProfile.businessName 은 NOT NULL → 필수. */
export class UpdateEmployerProfileDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  businessName!: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  businessRegNo?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  bizType?: string;

  @IsOptional()
  @IsLatitude()
  defaultSiteLat?: number;

  @IsOptional()
  @IsLongitude()
  defaultSiteLng?: number;

  @IsOptional()
  @IsIn(['bank_transfer', 'prepaid', 'agency_settle'])
  payoutMethod?: string;
}
