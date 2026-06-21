/**
 * AltSearchPort (03_IMPL §M7.5.5) — trigger_alt_search 시 대체 후보 탐색 위임(M5/M4 연동, 주입).
 * 미탑승 감지 등으로 발생한 mobility 신호의 auto_action='trigger_alt_search' 가 이 포트를 호출한다.
 * 본 마일스톤은 로그 스텁. M5 MatchFallback/M4 재탐색 안정화 후 어댑터 교체.
 */
export const ALT_SEARCH_PORT = Symbol('ALT_SEARCH_PORT');

export interface AltSearchPort {
  searchAlternates(jobId: string | null, userId: string, reason: string): Promise<void>;
}
