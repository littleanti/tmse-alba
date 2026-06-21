import { IsString, Matches, MaxLength, MinLength } from 'class-validator';

/** POST /v3/auth/verify 요청 (03_IMPL §M1.4.2). */
export class VerifyOtpDto {
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  requestId!: string;

  @IsString()
  @Matches(/^\d{6}$/, { message: 'code must be 6 digits' })
  code!: string;
}
