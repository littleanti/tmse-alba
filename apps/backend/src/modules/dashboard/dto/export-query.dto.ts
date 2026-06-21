import { Transform } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, IsUUID, Max, Min } from 'class-validator';

/**
 * GET /v3/reports/export 쿼리 (03_IMPL §M8.4.5).
 * reportId 직접 지정 또는 programId+year+month(quarter) 조합. format=csv|pdf.
 * 미허용 format 은 400(@IsIn).
 */
export class ExportQueryDto {
  @IsOptional()
  @IsString()
  reportId?: string;

  @IsOptional()
  @IsUUID()
  programId?: string;

  @IsOptional()
  @Transform(({ value }) => (value === undefined ? undefined : Number(value)))
  @IsInt()
  @Min(2000)
  @Max(2100)
  year?: number;

  @IsOptional()
  @Transform(({ value }) => (value === undefined ? undefined : Number(value)))
  @IsInt()
  @Min(1)
  @Max(12)
  month?: number;

  @IsOptional()
  @Transform(({ value }) => (value === undefined ? undefined : Number(value)))
  @IsInt()
  @Min(1)
  @Max(4)
  quarter?: number;

  @IsIn(['csv', 'pdf'])
  format!: 'csv' | 'pdf';
}
