/**
 * GET /v3/me/trust-state 응답 DTO (03_IMPL §M7.3).
 * 비낙인 원칙(PRD §11.2): 본 응답은 본인/기관 내부용이며, 시니어 UI 는 수치/등급을 직접 노출하지 않는다.
 */
import type { RiskAutoAction, RiskSeverity, RiskSignalType, TrustGrade } from '../enums/trust.enums';

export interface TrustStateTrust {
  score: number;
  grade: TrustGrade;
  completedJobs: number;
  noShowCount: number;
  cancellationCount: number;
  attendanceConfidenceAvg: number;
  mobilitySuccessAvg: number;
  peerRatingAvg: number | null;
  restrictionUntil: string | null;
  ruleVersion: string;
}

export interface TrustStateRiskSignal {
  id: string;
  type: RiskSignalType;
  severity: RiskSeverity;
  reason: string;
  autoAction: RiskAutoAction;
  createdAt: string;
}

export interface TrustStateResponse {
  userId: string;
  trust: TrustStateTrust;
  activeRiskSignals: TrustStateRiskSignal[];
}
