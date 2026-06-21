import { IsInt, IsOptional, IsUUID, Max, Min } from 'class-validator';
import { Type } from 'class-transformer';

/** GET /v3/compliance/welfare-state 쿼리 (03_IMPL §M6.3.4). */
export class WelfareStateQueryDto {
  /** 조회 대상 시니어(A 역할일 때 필수, S 는 본인으로 강제됨). */
  @IsOptional()
  @IsUUID()
  seniorId?: string;

  /** 적용 연도(미지정 시 서버 현재 연도). */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(2000)
  @Max(2100)
  year?: number;
}
