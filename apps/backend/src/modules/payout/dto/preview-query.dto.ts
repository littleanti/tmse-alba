import { IsUUID } from 'class-validator';

/** GET /v3/payouts/preview 쿼리 (03_IMPL §M6.3.1). */
export class PreviewQueryDto {
  @IsUUID()
  applicationId!: string;
}
