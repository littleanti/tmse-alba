import { Injectable } from '@nestjs/common';
import { haversine } from '../../job/job.geo';
import type {
  MobilityEstimateInput,
  MobilityEstimatePort,
  MobilityEstimateResult,
} from '../ports/mobility-estimate.port';

/**
 * SimpleMobilityEstimateAdapter (03_IMPL §M4.5/§M4.9) — M5 정밀화 전 1차 단순 모델.
 * 직선거리(haversine) 기반 도달 가능 판정: 픽업 제공 시 R2(15km), 미제공 시 R1(10km) 컷.
 * M5 에서 이력·날씨·차량용량을 반영한 어댑터로 교체한다(포트 인터페이스 고정).
 */
export const SIMPLE_MOBILITY_REACH_NO_PICKUP_M = 10_000;
export const SIMPLE_MOBILITY_REACH_PICKUP_M = 15_000;

@Injectable()
export class SimpleMobilityEstimateAdapter implements MobilityEstimatePort {
  async estimate(input: MobilityEstimateInput): Promise<MobilityEstimateResult> {
    const distanceM = Math.round(
      haversine(
        { lat: input.homeLat, lng: input.homeLng },
        { lat: input.siteLat, lng: input.siteLng },
      ),
    );
    const reachCutoff = input.pickupRequired
      ? SIMPLE_MOBILITY_REACH_PICKUP_M
      : SIMPLE_MOBILITY_REACH_NO_PICKUP_M;
    return { distanceM, reachable: distanceM <= reachCutoff };
  }
}
