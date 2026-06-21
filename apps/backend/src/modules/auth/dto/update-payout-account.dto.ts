import { IsString, Matches, MaxLength, MinLength } from 'class-validator';

/** PUT /v3/me/payout-account 요청 (03_IMPL §M1.4.5). 원문은 토큰화 후 폐기. */
export class UpdatePayoutAccountDto {
  /** 은행 코드(3자리 표준). */
  @IsString()
  @Matches(/^\d{3}$/, { message: 'bankCode must be 3 digits' })
  bankCode!: string;

  /** 계좌번호(숫자/하이픈). */
  @IsString()
  @Matches(/^[\d-]{8,20}$/, { message: 'invalid accountNo format' })
  accountNo!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(60)
  holderName!: string;
}
