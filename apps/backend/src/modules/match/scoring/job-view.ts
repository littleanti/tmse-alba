/**
 * JobView (03_IMPL §M4.5/§M4.6) — 하드 필터/스코어링이 다루는 공고 후보의 평면 표현.
 * 실 DB 1차 후보 SQL 의 SELECT 행(거리 포함)에 대응한다. Prisma client 에 의존하지 않는
 * 순수 타입이므로 단위 테스트에서 그대로 구성할 수 있다.
 */
import type { JobIntensity, JobWorkType } from '../../job/enums/job.enums';
import type { TrustSnapshot } from '../ports/trust.port';
import type { WelfareSnapshot } from '../ports/welfare.port';
import type { MobilityEstimateResult } from '../ports/mobility-estimate.port';

export interface JobView {
  jobId: string;
  workType: JobWorkType;
  wagePerDay: number;
  workDate: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  headcount: number;
  pickupRequired: boolean;
  workIntensity: JobIntensity;
  siteLat: number;
  siteLng: number;
  payoutDay?: string | null;
  distanceM: number; // 산출 시점 직선거리(haversine, m)
}

/** 포트 후처리(복지/신뢰/통근)가 부착된 JobView. 스코어링 입력. */
export interface EnrichedJobView extends JobView {
  _trust: TrustSnapshot;
  _welfare: WelfareSnapshot;
  _mobility: MobilityEstimateResult;
}
