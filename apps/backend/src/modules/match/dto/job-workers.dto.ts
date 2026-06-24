import type { ApplicationStatus } from '../enums/match.enums';

/** WorkCompletionProof.status (03_IMPL §M5). proof 미생성 시 null. */
export type ProofStatus =
  | 'pending'
  | 'pending_auto_retry'
  | 'verified'
  | 'rejected_or_no_show';

/**
 * GET /v3/jobs/{id}/workers 의 근무자 항목 (출근/검증 상태).
 * 시니어 실명/연락처는 절대 비노출 — maskKoreanName 으로 마스킹한다.
 */
export interface JobWorker {
  applicationId: string;
  /** masking.maskKoreanName(user.name) — 실명/연락처 비노출. */
  seniorMaskedName: string;
  applicationStatus: ApplicationStatus;
  /** WorkCompletionProof 존재 시 그 status, 없으면 null. */
  proofStatus: ProofStatus | null;
  /** WorkCompletionProof.verificationScore, 없으면 null. */
  verificationScore: number | null;
  /** ISO 또는 null. */
  confirmedAt: string | null;
}

export interface JobWorkersView {
  jobId: string;
  headcount: number;
  confirmedCount: number;
  workers: JobWorker[];
}
