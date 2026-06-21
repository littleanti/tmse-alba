/**
 * TrustUpdatePort (03_IMPL §M5.5) — verified 시 신뢰 갱신(주입).
 * 본 마일스톤은 로그 스텁. M7 Trust 구현 후 어댑터 교체.
 */
export const TRUST_UPDATE_PORT = Symbol('TRUST_UPDATE_PORT');

export interface TrustUpdatePort {
  onWorkCompleted(seniorId: string, applicationId: string, score: number): Promise<void>;
}
