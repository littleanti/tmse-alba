import type { Period } from '../domain/period';
import type { PayoutRow } from '../domain/budget.calc';

/**
 * MetricSourcePort (03_IMPL §M8.6) — 원천 테이블 read 추상화.
 * Match/Mobility/Attendance/Payout/Risk 모듈에 직접 결합하지 않고 인터페이스로 주입한다.
 * 실 구현(PrismaMetricSourceAdapter)은 SQL 집계를, 테스트는 인메모리 스텁을 주입한다.
 */
export const METRIC_SOURCE_PORT = Symbol('METRIC_SOURCE_PORT');

/** 집계 스코프: 기관·사업(전체 롤업이면 null)·기간. */
export interface MetricScope {
  agencyId: string;
  programId: string | null;
  period: Period;
}

/** 사업 식별/표시 메타 + 좌표 핀(Map 화면). */
export interface ProgramMeta {
  id: string;
  agencyId: string;
  programName: string;
  budgetCode: string;
  periodStart: Date;
  periodEnd: Date;
  supportPolicy: Record<string, unknown>;
  ruleVersion: string | null;
  budgetTotal: number;
}

export interface MapPoint {
  type: 'job' | 'pickup';
  lat: number;
  lng: number;
  count: number;
}

export interface JobStatusCounts {
  open: number;
  filled: number;
  done: number;
  cancelled: number;
}

export interface PayoutStatusCounts {
  paid: number;
  pending: number;
  failed: number;
  held: number;
  requested: number;
}

export interface RiskSignalView {
  id: string;
  type: string;
  severity: string;
  reason: string;
  autoAction: string;
  userId: string | null;
  jobId: string | null;
  programId: string | null;
  createdAt: Date;
}

export interface RiskSignalQuery {
  agencyId: string;
  programId?: string | null;
  severities?: string[];
  types?: string[];
  page: number;
  size: number;
}

export interface RiskSignalPage {
  total: number;
  summary: { info: number; warn: number; block: number };
  items: RiskSignalView[];
}

export interface MetricSourcePort {
  /** 자동 신청 완료(시니어 단독) 수 / 신청 시도 수. */
  countAutoApply(scope: MetricScope): Promise<{ completed: number; attempts: number }>;
  /** confirmed Application 수 / 신청(applied) 추천 수. */
  countMatchConfirmation(scope: MetricScope): Promise<{ confirmed: number; applied: number }>;
  /** 탑승 완료 MobilityPlan 수 / 픽업 필요 건수. */
  countBoardings(scope: MetricScope): Promise<{ done: number; required: number }>;
  /** check_in 보유 Application 수. */
  countCheckIns(scope: MetricScope): Promise<number>;
  /** 검증 완료 증빙 / 전체 증빙. */
  countCompletionProofs(scope: MetricScope): Promise<{ verified: number; total: number }>;
  /** 지급 상태 카운트(paid/requested/failed/held/pending). */
  countPayouts(scope: MetricScope): Promise<PayoutStatusCounts>;
  /** 노쇼 Application 수. */
  countNoShows(scope: MetricScope): Promise<number>;
  /** distinct 참여자 수. */
  countParticipants(scope: MetricScope): Promise<number>;
  /** 활성 block RiskSignal 수. */
  countHighRiskAlerts(scope: MetricScope): Promise<number>;
  /** 예산 집행 합산용 Payout 행. */
  listPayoutRows(scope: MetricScope): Promise<PayoutRow[]>;
  /** 사업 메타(예산·룰버전·정책). null = 미존재/타기관. */
  getProgram(programId: string): Promise<ProgramMeta | null>;
  /** 기관 소유 사업 id 목록(롤업 대상). */
  listProgramIds(agencyId: string): Promise<string[]>;
  /** 사업 단위 공고 상태 카운트. */
  countJobStatuses(scope: MetricScope): Promise<JobStatusCounts>;
  /** 좌표 핀(Map 화면). */
  listMapPoints(scope: MetricScope): Promise<MapPoint[]>;
  /** 위험 신호 페이지 조회(필터/요약). */
  queryRiskSignals(query: RiskSignalQuery): Promise<RiskSignalPage>;
}
