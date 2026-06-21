import { IsIn, IsOptional, IsString, Matches } from 'class-validator';

/** GET /v3/dashboard/overview 쿼리 (03_IMPL §M8.4.1). */
export class OverviewQueryDto {
  /** today | day (기본 today). day 일 때 date 사용. */
  @IsOptional()
  @IsIn(['today', 'day'])
  period?: 'today' | 'day';

  /** YYYY-MM-DD (period=day 시 대상일). */
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'date must be YYYY-MM-DD' })
  date?: string;
}
