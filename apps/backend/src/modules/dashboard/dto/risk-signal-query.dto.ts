import { Transform } from 'class-transformer';
import { IsInt, IsOptional, IsString, IsUUID, Max, Min } from 'class-validator';

/** GET /v3/dashboard/risk-signals 쿼리 (03_IMPL §M8.4.3). */
export class RiskSignalQueryDto {
  /** 콤마구분 severity 목록(info,warn,block). */
  @IsOptional()
  @IsString()
  severity?: string;

  /** 콤마구분 type 목록(payout,welfare,...). */
  @IsOptional()
  @IsString()
  type?: string;

  @IsOptional()
  @IsUUID()
  programId?: string;

  @IsOptional()
  @Transform(({ value }) => (value === undefined ? 1 : Number(value)))
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Transform(({ value }) => (value === undefined ? 50 : Number(value)))
  @IsInt()
  @Min(1)
  @Max(200)
  size?: number;
}
