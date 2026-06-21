import type {
  JobStatusCounts,
  MapPoint,
  MetricScope,
  MetricSourcePort,
  PayoutStatusCounts,
  ProgramMeta,
  RiskSignalPage,
  RiskSignalQuery,
  RiskSignalView,
} from '../ports/metric-source.port';
import type { PayoutRow } from '../domain/budget.calc';

/**
 * FakeMetricSource — 인메모리 MetricSourcePort 스텁(테스트 전용).
 * DB 없이 지표 정합성·기관 스코프·캐시 무효화·롤업 멱등성을 검증한다(00_BUILD_CONTEXT §5).
 * 시드 데이터로 카운트를 결정하며, computeMetrics 의 입력으로 직결된다.
 */
export interface FakeSeed {
  programs: ProgramMeta[];
  payoutsByProgram?: Record<string, PayoutRow[]>;
  countsByScopeKey?: Record<string, Partial<ScopeCounts>>;
  riskSignals?: RiskSignalView[];
  mapPoints?: Record<string, MapPoint[]>;
  jobStatuses?: Record<string, JobStatusCounts>;
}

export interface ScopeCounts {
  autoApply: { completed: number; attempts: number };
  matchConfirmation: { confirmed: number; applied: number };
  boardings: { done: number; required: number };
  checkIns: number;
  completions: { verified: number; total: number };
  payouts: PayoutStatusCounts;
  noShows: number;
  participants: number;
  highRiskAlerts: number;
}

const ZERO: ScopeCounts = {
  autoApply: { completed: 0, attempts: 0 },
  matchConfirmation: { confirmed: 0, applied: 0 },
  boardings: { done: 0, required: 0 },
  checkIns: 0,
  completions: { verified: 0, total: 0 },
  payouts: { paid: 0, pending: 0, failed: 0, held: 0, requested: 0 },
  noShows: 0,
  participants: 0,
  highRiskAlerts: 0,
};

function scopeKey(scope: MetricScope): string {
  return `${scope.agencyId}:${scope.programId ?? 'all'}`;
}

export class FakeMetricSource implements MetricSourcePort {
  constructor(private readonly seed: FakeSeed) {}

  private counts(scope: MetricScope): ScopeCounts {
    const override = this.seed.countsByScopeKey?.[scopeKey(scope)] ?? {};
    return { ...ZERO, ...override } as ScopeCounts;
  }

  async countAutoApply(scope: MetricScope) {
    return this.counts(scope).autoApply;
  }
  async countMatchConfirmation(scope: MetricScope) {
    return this.counts(scope).matchConfirmation;
  }
  async countBoardings(scope: MetricScope) {
    return this.counts(scope).boardings;
  }
  async countCheckIns(scope: MetricScope) {
    return this.counts(scope).checkIns;
  }
  async countCompletionProofs(scope: MetricScope) {
    return this.counts(scope).completions;
  }
  async countPayouts(scope: MetricScope) {
    return this.counts(scope).payouts;
  }
  async countNoShows(scope: MetricScope) {
    return this.counts(scope).noShows;
  }
  async countParticipants(scope: MetricScope) {
    return this.counts(scope).participants;
  }
  async countHighRiskAlerts(scope: MetricScope) {
    return this.counts(scope).highRiskAlerts;
  }

  async listPayoutRows(scope: MetricScope): Promise<PayoutRow[]> {
    if (scope.programId) {
      return this.seed.payoutsByProgram?.[scope.programId] ?? [];
    }
    // 기관 전체: 소속 사업 합산.
    const ids = await this.listProgramIds(scope.agencyId);
    return ids.flatMap((id) => this.seed.payoutsByProgram?.[id] ?? []);
  }

  async getProgram(programId: string): Promise<ProgramMeta | null> {
    return this.seed.programs.find((p) => p.id === programId) ?? null;
  }

  async listProgramIds(agencyId: string): Promise<string[]> {
    return this.seed.programs.filter((p) => p.agencyId === agencyId).map((p) => p.id);
  }

  async listAgencyIds(): Promise<string[]> {
    return [...new Set(this.seed.programs.map((p) => p.agencyId))];
  }

  async countJobStatuses(scope: MetricScope): Promise<JobStatusCounts> {
    return (
      this.seed.jobStatuses?.[scope.programId ?? 'all'] ?? {
        open: 0,
        filled: 0,
        done: 0,
        cancelled: 0,
      }
    );
  }

  async listMapPoints(scope: MetricScope): Promise<MapPoint[]> {
    return this.seed.mapPoints?.[scope.programId ?? 'all'] ?? [];
  }

  async queryRiskSignals(query: RiskSignalQuery): Promise<RiskSignalPage> {
    let items = (this.seed.riskSignals ?? []).filter((r) => {
      // 기관 스코프: programId 가 지정되면 해당 사업 신호만.
      if (query.programId && r.programId !== query.programId) return false;
      if (query.severities && !query.severities.includes(r.severity)) return false;
      if (query.types && !query.types.includes(r.type)) return false;
      return true;
    });
    const summary = { info: 0, warn: 0, block: 0 };
    // summary 는 필터(severity 제외) 적용 전 전체 기준이 아니라, 기관/사업·type 필터 적용 후 기준으로 집계.
    const summarySrc = (this.seed.riskSignals ?? []).filter((r) => {
      if (query.programId && r.programId !== query.programId) return false;
      if (query.types && !query.types.includes(r.type)) return false;
      return true;
    });
    for (const r of summarySrc) {
      const sev = r.severity as 'info' | 'warn' | 'block';
      if (sev in summary) summary[sev]++;
    }
    const total = items.length;
    const start = (query.page - 1) * query.size;
    items = items.slice(start, start + query.size);
    return { total, summary, items };
  }
}
