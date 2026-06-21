/**
 * RiskSignal 도메인 타입 (03_IMPL §M7.2). Prisma 행을 정규화한 뷰.
 */
import type { RiskAutoAction, RiskSeverity, RiskSignalType } from '../enums/trust.enums';

export interface RiskSignalRow {
  id: string;
  userId: string;
  jobId: string | null;
  type: RiskSignalType;
  severity: RiskSeverity;
  reason: string;
  detailJson: Record<string, unknown> | null;
  autoAction: RiskAutoAction;
  ruleVersion: string;
  resolvedAt: Date | null;
  createdAt: Date;
}
