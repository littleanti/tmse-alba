/**
 * CompletionProofPort (03_IMPL §M6.5) — 근무 완료 증빙(M5) 조회 추상화.
 * auto-request 의 입력(application_id, completion_proof_id)에 대해 verified 증빙과
 * 지급 계산에 필요한 사실(세전 일당, 근무일, 시니어/구인자/공고)을 반환한다.
 * 미검증/부존재면 null → 호출부에서 409 ConflictException.
 */
export const COMPLETION_PROOF_PORT = Symbol('COMPLETION_PROOF_PORT');

export interface VerifiedCompletion {
  applicationId: string;
  completionProofId: string;
  seniorId: string;
  employerId: string;
  jobId: string;
  grossPerDay: number; // 공고 wage_per_day(세전 일당)
  workDate: Date; // 근무일(룰 연도 매칭)
}

export interface CompletionProofPort {
  /** verified 증빙 + 지급 사실을 반환. 미검증/부존재면 null. */
  getVerified(
    applicationId: string,
    completionProofId: string,
  ): Promise<VerifiedCompletion | null>;
}
