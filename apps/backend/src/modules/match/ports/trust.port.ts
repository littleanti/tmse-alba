/**
 * TrustPort (03_IMPL §M4.5) — M7 신뢰·위험 엔진 소유. 본 마일스톤은 스텁 주입.
 * MatchService/HardFilterService 는 이 인터페이스 뒤로만 의존하며,
 * M7 에서 어댑터만 교체한다(서비스 본문 수정 금지).
 */
export const TRUST_PORT = Symbol('TRUST_PORT');

export interface TrustSnapshot {
  score: number; // 0..1 정규화
  band: 'low' | 'mid' | 'high';
  isRestricted: boolean; // 정책상 일시 제한 → 하드 블록
}

export interface TrustPort {
  getSnapshot(seniorId: string): Promise<TrustSnapshot>;
}
