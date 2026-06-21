import { Inject, Injectable } from '@nestjs/common';
import { TRUST_PORT, type TrustPort } from '../ports/trust.port';
import { WELFARE_PORT, type WelfarePort } from '../ports/welfare.port';
import {
  MOBILITY_ESTIMATE_PORT,
  type MobilityEstimatePort,
} from '../ports/mobility-estimate.port';
import type { EnrichedJobView, JobView } from './job-view';

/**
 * HardFilterService (03_IMPL §M4.6) — 포트 후처리 하드 블록.
 * 1차 후보 SQL(거리·시간·작업회피·정원, CandidateRepository) 통과분에 대해
 * 복지 차단·신뢰 제한·통근 도달 불가를 포트로 거른다.
 *
 * - 신뢰 제한(TrustPort.isRestricted): 전면 차단 → []. (T7)
 * - 복지 차단(WelfarePort.isBlocked): 해당 후보 제외. (T6)
 * - 통근 불가(MobilityEstimatePort.reachable=false): 해당 후보 제외.
 *
 * 포트는 DI 토큰 뒤로만 의존하므로 M5/M6/M7 은 어댑터만 교체한다(본문 수정 금지).
 */
@Injectable()
export class HardFilterService {
  constructor(
    @Inject(TRUST_PORT) private readonly trust: TrustPort,
    @Inject(WELFARE_PORT) private readonly welfare: WelfarePort,
    @Inject(MOBILITY_ESTIMATE_PORT) private readonly mobility: MobilityEstimatePort,
  ) {}

  async filter(
    seniorId: string,
    home: { lat: number; lng: number },
    rows: JobView[],
  ): Promise<EnrichedJobView[]> {
    const trust = await this.trust.getSnapshot(seniorId);
    if (trust.isRestricted) return []; // 신뢰 제한 → 전면 차단 (T7)

    const out: EnrichedJobView[] = [];
    for (const j of rows) {
      const welfare = await this.welfare.getSnapshot(seniorId, j);
      if (welfare.isBlocked) continue; // 복지 차단 (T6)

      const mob = await this.mobility.estimate({
        homeLat: home.lat,
        homeLng: home.lng,
        siteLat: j.siteLat,
        siteLng: j.siteLng,
        pickupRequired: j.pickupRequired,
        startTime: j.startTime,
      });
      if (!mob.reachable) continue; // 통근 도달 불가

      out.push({ ...j, _trust: trust, _welfare: welfare, _mobility: mob });
    }
    return out;
  }
}
