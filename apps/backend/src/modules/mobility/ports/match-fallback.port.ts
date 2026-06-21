/**
 * MatchFallbackPort (03_IMPL §M5.5) — 미탑승·지연 시 대체 후보 탐색 트리거(주입).
 * 본 마일스톤은 로그 스텁. M4/M7 Match 재탐색 구현 후 어댑터 교체(발행 지점은 M5 고정).
 */
export const MATCH_FALLBACK_PORT = Symbol('MATCH_FALLBACK_PORT');

export interface MatchFallbackPort {
  searchAlternates(applicationId: string, reason: 'no_boarding' | 'delay'): Promise<void>;
}
