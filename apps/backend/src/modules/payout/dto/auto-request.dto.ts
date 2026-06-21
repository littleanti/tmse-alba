import { IsUUID } from 'class-validator';

/** POST /v3/payouts/auto-request 요청 (03_IMPL §M6.3.2). */
export class AutoRequestDto {
  @IsUUID()
  applicationId!: string;

  @IsUUID()
  completionProofId!: string;
}
