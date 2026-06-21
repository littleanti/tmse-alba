import {
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  METRIC_SOURCE_PORT,
  type MetricScope,
  type MetricSourcePort,
  type RiskSignalQuery,
} from '../ports/metric-source.port';
import { MetricCacheService } from './metric-cache.service';
import { BudgetService } from './budget.service';
import { dayPeriod, type Period } from '../domain/period';
import type { MetricBundle } from '../domain/metrics.calc';

/**
 * DashboardService (03_IMPL §M8.4) — overview/program/risk read 모델 조립 + 기관 스코프 강제.
 *
 * 기관 스코프: agency_admin 의 agencyId 와 다른 기관 데이터 접근은 차단한다(타기관 사업 조회 시
 * 정보 노출 방지를 위해 404; 03_IMPL §M8.11). 미인증/권한은 컨트롤러·가드에서 처리.
 */
@Injectable()
export class DashboardService {
  constructor(
    @Inject(METRIC_SOURCE_PORT) private readonly source: MetricSourcePort,
    private readonly cache: MetricCacheService,
    private readonly budget: BudgetService,
  ) {}

  /** Overview: 기관 전체(program_id NULL) 오늘 현황 + 핵심 지표 10종 + 자동화 블록. */
  async overview(agencyId: string, date?: string): Promise<OverviewResponse> {
    const period = this.resolveDay(date);
    const { bundle, cache, generatedAt } = await this.cache.getMetrics(agencyId, null, period);

    const scope: MetricScope = { agencyId, programId: null, period };
    const [matchConf, boardings, checkIns, completions, payouts] = await Promise.all([
      this.source.countMatchConfirmation(scope),
      this.source.countBoardings(scope),
      this.source.countCheckIns(scope),
      this.source.countCompletionProofs(scope),
      this.source.countPayouts(scope),
    ]);

    const automation = this.deriveAutomation(bundle, payouts.failed, payouts.requested);

    return {
      agencyId,
      period: { type: period.type, start: period.start.toISOString(), end: period.end.toISOString() },
      today: {
        applications: bundle.auto_apply_completion_rate.numerator ?? 0,
        matchesConfirmed: matchConf.confirmed,
        boardings: boardings.done,
        checkIns,
        completionsVerified: completions.verified,
        payoutsPaid: payouts.paid,
      },
      metrics: bundle,
      automation,
      generatedAt,
      cache,
    };
  }

  /** Program: 사업별 예산·참여자·근무완료·지급 + 예산 분리 + 좌표 핀. 기관 스코프 강제. */
  async program(agencyId: string, programId: string): Promise<ProgramResponse> {
    const prog = await this.source.getProgram(programId);
    // 미존재 또는 타기관 사업 → 404(정보 노출 방지).
    if (!prog || prog.agencyId !== agencyId) {
      throw new NotFoundException('program not found');
    }

    const period: Period = {
      type: 'monthly',
      start: prog.periodStart,
      end: new Date(prog.periodEnd.getTime() + 24 * 60 * 60 * 1000), // 종료일 포함(반열림 보정)
    };
    const scope: MetricScope = { agencyId, programId, period };

    const [{ bundle }, exec, participants, jobStatuses, completions, payouts, mapPoints] =
      await Promise.all([
        this.cache.getMetrics(agencyId, programId, period),
        this.budget.forProgram(programId, period),
        this.source.countParticipants(scope),
        this.source.countJobStatuses(scope),
        this.source.countCompletionProofs(scope),
        this.source.countPayouts(scope),
        this.source.listMapPoints(scope),
      ]);

    const matchConf = await this.source.countMatchConfirmation(scope);

    return {
      programId,
      programName: prog.programName,
      budgetCode: prog.budgetCode,
      period: {
        start: prog.periodStart.toISOString().slice(0, 10),
        end: prog.periodEnd.toISOString().slice(0, 10),
      },
      ruleVersion: prog.ruleVersion,
      supportPolicy: prog.supportPolicy,
      participants: { total: participants, active: matchConf.confirmed },
      jobs: jobStatuses,
      completion: {
        verified: completions.verified,
        rejected: Math.max(0, completions.total - completions.verified),
      },
      budget: exec ?? {
        total: prog.budgetTotal,
        executed: 0,
        executionRate: 0,
        supportAmount: 0,
        employerAmount: 0,
        remaining: prog.budgetTotal,
      },
      payouts: {
        paid: payouts.paid,
        pending: payouts.pending,
        failed: payouts.failed,
        held: payouts.held,
      },
      metrics: {
        no_show_rate: { value: bundle.no_show_rate.value },
        payout_success_rate: { value: bundle.payout_success_rate.value },
      },
      mapPoints,
    };
  }

  /** Risk: 위험 신호 페이지(필터/요약). 기관 스코프는 source 쿼리에 agencyId 강제. */
  async riskSignals(
    agencyId: string,
    query: { severity?: string; type?: string; programId?: string; page?: number; size?: number },
  ): Promise<RiskResponse> {
    const page = query.page ?? 1;
    const size = query.size ?? 50;
    const q: RiskSignalQuery = {
      agencyId,
      programId: query.programId ?? null,
      severities: splitCsv(query.severity),
      types: splitCsv(query.type),
      page,
      size,
    };
    const result = await this.source.queryRiskSignals(q);
    return {
      total: result.total,
      page,
      size,
      summary: result.summary,
      items: result.items.map((r) => ({
        id: r.id,
        type: r.type,
        severity: r.severity,
        reason: r.reason,
        autoAction: r.autoAction,
        userId: r.userId,
        jobId: r.jobId,
        programId: r.programId,
        createdAt: r.createdAt.toISOString(),
      })),
    };
  }

  /** 사업 소유 검증(report export 등에서 재사용). 타기관/미존재 시 throw. */
  async assertProgramScope(agencyId: string, programId: string): Promise<void> {
    const prog = await this.source.getProgram(programId);
    if (!prog) throw new NotFoundException('program not found');
    if (prog.agencyId !== agencyId) throw new ForbiddenException('cross-agency access');
  }

  private resolveDay(date?: string): Period {
    if (date) {
      const d = new Date(`${date}T00:00:00.000Z`);
      return dayPeriod(d, 'daily');
    }
    return dayPeriod(new Date(), 'daily');
  }

  /** 자동화 블록: automationRate 는 성공 비율 근사(완료검증·지급성공 평균), failureRate=지급 실패율. */
  private deriveAutomation(
    bundle: MetricBundle,
    payoutsFailed: number,
    payoutsRequested: number,
  ): { automationRate: number; failureRate: number; retrying: number } {
    const verif = bundle.work_completion_verification_rate.value;
    const paySucc = bundle.payout_success_rate.value;
    const automationRate = +(((verif + paySucc) / 2) || 0).toFixed(4);
    const failureRate = payoutsRequested > 0 ? +(payoutsFailed / payoutsRequested).toFixed(4) : 0;
    return { automationRate, failureRate, retrying: 0 };
  }
}

function splitCsv(v?: string): string[] | undefined {
  if (!v) return undefined;
  const parts = v
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return parts.length > 0 ? parts : undefined;
}

// ─────────────────────── 응답 타입(03_IMPL §M8.4 형태) ───────────────────────

export interface OverviewResponse {
  agencyId: string;
  period: { type: string; start: string; end: string };
  today: {
    applications: number;
    matchesConfirmed: number;
    boardings: number;
    checkIns: number;
    completionsVerified: number;
    payoutsPaid: number;
  };
  metrics: MetricBundle;
  automation: { automationRate: number; failureRate: number; retrying: number };
  generatedAt: string;
  cache: { hit: boolean; staleSeconds: number };
}

export interface ProgramResponse {
  programId: string;
  programName: string;
  budgetCode: string;
  period: { start: string; end: string };
  ruleVersion: string | null;
  supportPolicy: Record<string, unknown>;
  participants: { total: number; active: number };
  jobs: { open: number; filled: number; done: number; cancelled: number };
  completion: { verified: number; rejected: number };
  budget: {
    total: number;
    executed: number;
    executionRate: number;
    supportAmount: number;
    employerAmount: number;
    remaining: number;
  };
  payouts: { paid: number; pending: number; failed: number; held: number };
  metrics: {
    no_show_rate: { value: number };
    payout_success_rate: { value: number };
  };
  mapPoints: Array<{ type: string; lat: number; lng: number; count: number }>;
}

export interface RiskResponse {
  total: number;
  page: number;
  size: number;
  summary: { info: number; warn: number; block: number };
  items: Array<{
    id: string;
    type: string;
    severity: string;
    reason: string;
    autoAction: string;
    userId: string | null;
    jobId: string | null;
    programId: string | null;
    createdAt: string;
  }>;
}
