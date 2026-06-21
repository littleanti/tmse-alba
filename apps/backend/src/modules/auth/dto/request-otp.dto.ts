import { IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

/** POST /v3/auth/otp 요청 (03_IMPL §M1.4.1). */
export class RequestOtpDto {
  @IsString()
  @MinLength(9)
  @MaxLength(20)
  phone!: string;

  /** 신규 가입 시 부여될 역할(선택). system 은 외부 발급 불가. */
  @IsOptional()
  @IsIn(['senior', 'employer', 'agency_admin'])
  role?: 'senior' | 'employer' | 'agency_admin';
}
