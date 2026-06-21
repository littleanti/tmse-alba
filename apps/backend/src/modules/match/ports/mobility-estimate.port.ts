/**
 * MobilityEstimatePort (03_IMPL §M4.5) — M5 통근거리 추정 정밀화 전 1차 단순 모델.
 * 거리(distanceM) + 도달 가능 여부(reachable)를 반환. reachable=false 면 하드 블록(통근 불가).
 * M5 에서 이력·날씨·차량용량을 반영해 어댑터만 교체한다(서비스 본문 수정 금지).
 */
export const MOBILITY_ESTIMATE_PORT = Symbol('MOBILITY_ESTIMATE_PORT');

export interface MobilityEstimateInput {
  homeLat: number;
  homeLng: number;
  siteLat: number;
  siteLng: number;
  pickupRequired: boolean;
  startTime: string;
}

export interface MobilityEstimateResult {
  distanceM: number;
  reachable: boolean;
}

export interface MobilityEstimatePort {
  estimate(input: MobilityEstimateInput): Promise<MobilityEstimateResult>;
}
