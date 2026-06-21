import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../../common/prisma/prisma.service';
import type {
  JobStatusCounts,
  MapPoint,
  MetricScope,
  MetricSourcePort,
  PayoutStatusCounts,
  ProgramMeta,
  RiskSignalPage,
  RiskSignalQuery,
} from '../ports/metric-source.port';
import type { PayoutRow } from '../domain/budget.calc';

/**
 * PrismaMetricSourceAdapter (03_IMPL §M8.6/§M8.10) — 원천 테이블 read-only 집계 구현.
 *
 * 모든 테이블은 이름으로만 참조(read-only). 사업 스코프 집계는 program_id → Job → Application 경로로,
 * 기관 스코프(programId NULL)는 기관 소유 사업 전체로 확장한다. 기간 귀속은 [start, end) 반열림.
 *
 * DB 없는 환경(00_BUILD_CONTEXT §5)에서도 부트/요청이 깨지지 않도록 쿼리 실패를 흡수해 0/빈값을
 * 반환한다(테스트는 인메모리 스텁 포트를 주입하므로 본 어댑터의 SQL 정확성은 명세 단일 출처를 따른다).
 */
@Injectable()
export class PrismaMetricSourceAdapter implements MetricSourcePort {
  private readonly logger = new Logger(PrismaMetricSourceAdapter.name);

  constructor(private readonly prisma: PrismaService) {}

  /** 스코프의 대상 jobId 목록(사업/기관 → Job). 기간은 work_date 로 좁힌다. */
  private async jobIdsForScope(scope: MetricScope): Promise<string[]> {
    return this.safe(async () => {
      const programIds = scope.programId
        ? [scope.programId]
        : await this.programIdsOf(scope.agencyId);
      if (programIds.length === 0) return [];
      const jobs = await this.prisma.job.findMany({
        where: {
          programId: { in: programIds },
          workDate: { gte: scope.period.start, lt: scope.period.end },
        },
        select: { id: true },
      });
      return jobs.map((j) => j.id as string);
    }, [] as string[]);
  }

  private async programIdsOf(agencyId: string): Promise<string[]> {
    const progs = await this.prisma.b2GProgram.findMany({
      where: { agencyId },
      select: { id: true },
    });
    return progs.map((p) => p.id as string);
  }

  async countAutoApply(scope: MetricScope): Promise<{ completed: number; attempts: number }> {
    return this.safe(async () => {
      const jobIds = await this.jobIdsForScope(scope);
      if (jobIds.length === 0) return { completed: 0, attempts: 0 };
      const apps = await this.prisma.application.findMany({
        where: { jobId: { in: jobIds }, appliedAt: { gte: scope.period.start, lt: scope.period.end } },
        select: { status: true, recommendationId: true },
      });
      // 자동 신청 완료: 추천(recommendation) 경유 + applied 이상 상태.
      const attempts = apps.length;
      const completed = apps.filter(
        (a) => a.recommendationId != null && a.status !== 'cancelled',
      ).length;
      return { completed, attempts };
    }, { completed: 0, attempts: 0 });
  }

  async countMatchConfirmation(
    scope: MetricScope,
  ): Promise<{ confirmed: number; applied: number }> {
    return this.safe(async () => {
      const jobIds = await this.jobIdsForScope(scope);
      if (jobIds.length === 0) return { confirmed: 0, applied: 0 };
      const [confirmed, applied] = await Promise.all([
        this.prisma.application.count({
          where: { jobId: { in: jobIds }, status: 'confirmed' },
        }),
        this.prisma.matchRecommendation.count({
          where: { jobId: { in: jobIds }, status: 'accepted' },
        }),
      ]);
      return { confirmed, applied };
    }, { confirmed: 0, applied: 0 });
  }

  async countBoardings(scope: MetricScope): Promise<{ done: number; required: number }> {
    return this.safe(async () => {
      const jobIds = await this.jobIdsForScope(scope);
      if (jobIds.length === 0) return { done: 0, required: 0 };
      const plans = await this.prisma.mobilityPlan.findMany({
        where: { application: { jobId: { in: jobIds } } },
        select: { id: true, boardingEvents: { select: { id: true }, take: 1 } },
      });
      const required = plans.length;
      const done = plans.filter((p) => p.boardingEvents.length > 0).length;
      return { done, required };
    }, { done: 0, required: 0 });
  }

  async countCheckIns(scope: MetricScope): Promise<number> {
    return this.safe(async () => {
      const jobIds = await this.jobIdsForScope(scope);
      if (jobIds.length === 0) return 0;
      const apps = await this.prisma.application.findMany({
        where: {
          jobId: { in: jobIds },
          attendanceEvents: { some: { type: 'check_in' } },
        },
        select: { id: true },
      });
      return apps.length;
    }, 0);
  }

  async countCompletionProofs(
    scope: MetricScope,
  ): Promise<{ verified: number; total: number }> {
    return this.safe(async () => {
      const jobIds = await this.jobIdsForScope(scope);
      if (jobIds.length === 0) return { verified: 0, total: 0 };
      const proofs = await this.prisma.workCompletionProof.findMany({
        where: { application: { jobId: { in: jobIds } } },
        select: { status: true },
      });
      const total = proofs.length;
      const verified = proofs.filter((p) => p.status === 'verified').length;
      return { verified, total };
    }, { verified: 0, total: 0 });
  }

  async countPayouts(scope: MetricScope): Promise<PayoutStatusCounts> {
    return this.safe(async () => {
      const rows = await this.payoutRowsRaw(scope);
      const counts: PayoutStatusCounts = {
        paid: 0,
        pending: 0,
        failed: 0,
        held: 0,
        requested: 0,
      };
      for (const r of rows) {
        if (r.status === 'paid') counts.paid++;
        else if (r.status === 'pending') counts.pending++;
        else if (r.status === 'failed') counts.failed++;
        else if (r.status === 'held') counts.held++;
        // requested 이상(지급 요청 생성): requested/retrying/paid/failed/held 모두 포함.
        if (r.status !== 'pending') counts.requested++;
      }
      return counts;
    }, { paid: 0, pending: 0, failed: 0, held: 0, requested: 0 });
  }

  async countNoShows(scope: MetricScope): Promise<number> {
    return this.safe(async () => {
      const jobIds = await this.jobIdsForScope(scope);
      if (jobIds.length === 0) return 0;
      return this.prisma.application.count({
        where: { jobId: { in: jobIds }, status: 'no_show' },
      });
    }, 0);
  }

  async countParticipants(scope: MetricScope): Promise<number> {
    return this.safe(async () => {
      const jobIds = await this.jobIdsForScope(scope);
      if (jobIds.length === 0) return 0;
      const apps = await this.prisma.application.findMany({
        where: { jobId: { in: jobIds }, status: { in: ['confirmed', 'completed'] } },
        select: { seniorId: true },
        distinct: ['seniorId'],
      });
      return apps.length;
    }, 0);
  }

  async countHighRiskAlerts(scope: MetricScope): Promise<number> {
    return this.safe(async () => {
      const jobIds = await this.jobIdsForScope(scope);
      const where: Record<string, unknown> = { severity: 'block', resolvedAt: null };
      if (jobIds.length > 0) where.jobId = { in: jobIds };
      else if (scope.programId) return 0; // 사업 스코프인데 해당 job 없음
      return this.prisma.riskSignal.count({ where });
    }, 0);
  }

  async listPayoutRows(scope: MetricScope): Promise<PayoutRow[]> {
    return this.safe(async () => this.payoutRowsRaw(scope), [] as PayoutRow[]);
  }

  private async payoutRowsRaw(scope: MetricScope): Promise<PayoutRow[]> {
    const jobIds = await this.jobIdsForScope(scope);
    if (jobIds.length === 0) return [];
    const appIds = (
      await this.prisma.application.findMany({
        where: { jobId: { in: jobIds } },
        select: { id: true },
      })
    ).map((a) => a.id as string);
    if (appIds.length === 0) return [];
    const payouts = (await this.prisma.payout.findMany({
      where: { applicationId: { in: appIds } },
    })) as Array<Record<string, unknown>>;
    return payouts.map((p) => ({
      status: p.status as string,
      supportAmount: toNum(p.supportAmount),
      employerAmount: toNum(p.employerAmount),
    }));
  }

  async getProgram(programId: string): Promise<ProgramMeta | null> {
    return this.safe(async () => {
      const p = (await this.prisma.b2GProgram.findUnique({
        where: { id: programId },
      })) as Record<string, unknown> | null;
      if (!p) return null;
      const policy = (p.supportPolicy as Record<string, unknown>) ?? {};
      return {
        id: p.id as string,
        agencyId: p.agencyId as string,
        programName: p.programName as string,
        budgetCode: p.budgetCode as string,
        periodStart: p.periodStart as Date,
        periodEnd: p.periodEnd as Date,
        supportPolicy: policy,
        ruleVersion: (policy.ruleVersion as string | undefined) ?? null,
        budgetTotal: toNum(policy.budgetTotal ?? policy.budget_total ?? 0),
      };
    }, null);
  }

  async listProgramIds(agencyId: string): Promise<string[]> {
    return this.safe(async () => this.programIdsOf(agencyId), [] as string[]);
  }

  /** 롤업 대상 기관 식별(MetricRollupService.discoverAgencies 보강 메서드). */
  async listAgencyIds(): Promise<string[]> {
    return this.safe(async () => {
      const agencies = await this.prisma.agency.findMany({ select: { id: true } });
      return agencies.map((a) => a.id as string);
    }, [] as string[]);
  }

  async countJobStatuses(scope: MetricScope): Promise<JobStatusCounts> {
    return this.safe(async () => {
      const programIds = scope.programId
        ? [scope.programId]
        : await this.programIdsOf(scope.agencyId);
      const counts: JobStatusCounts = { open: 0, filled: 0, done: 0, cancelled: 0 };
      if (programIds.length === 0) return counts;
      const jobs = await this.prisma.job.findMany({
        where: { programId: { in: programIds } },
        select: { status: true },
      });
      for (const j of jobs) {
        const s = j.status as string;
        if (s === 'open' || s === 'matching') counts.open++;
        else if (s === 'filled') counts.filled++;
        else if (s === 'done') counts.done++;
        else if (s === 'cancelled') counts.cancelled++;
      }
      return counts;
    }, { open: 0, filled: 0, done: 0, cancelled: 0 });
  }

  async listMapPoints(scope: MetricScope): Promise<MapPoint[]> {
    return this.safe(async () => {
      const programIds = scope.programId
        ? [scope.programId]
        : await this.programIdsOf(scope.agencyId);
      if (programIds.length === 0) return [];
      const jobs = await this.prisma.job.findMany({
        where: { programId: { in: programIds } },
        select: { siteLat: true, siteLng: true, pickupLat: true, pickupLng: true },
      });
      const points: MapPoint[] = [];
      for (const j of jobs) {
        if (j.siteLat != null && j.siteLng != null) {
          points.push({ type: 'job', lat: j.siteLat as number, lng: j.siteLng as number, count: 1 });
        }
        if (j.pickupLat != null && j.pickupLng != null) {
          points.push({
            type: 'pickup',
            lat: j.pickupLat as number,
            lng: j.pickupLng as number,
            count: 1,
          });
        }
      }
      return points;
    }, [] as MapPoint[]);
  }

  async queryRiskSignals(query: RiskSignalQuery): Promise<RiskSignalPage> {
    return this.safe(async () => {
      const programIds = query.programId
        ? [query.programId]
        : await this.programIdsOf(query.agencyId);
      const jobIds = (
        await this.prisma.job.findMany({
          where: { programId: { in: programIds } },
          select: { id: true },
        })
      ).map((j) => j.id as string);

      const where: Record<string, unknown> = {};
      if (jobIds.length > 0) where.jobId = { in: jobIds };
      else where.jobId = { in: ['__none__'] }; // 기관에 job 없음 → 빈 결과
      if (query.severities && query.severities.length > 0) {
        where.severity = { in: query.severities };
      }
      if (query.types && query.types.length > 0) {
        where.type = { in: query.types };
      }

      const all = (await this.prisma.riskSignal.findMany({
        where,
        orderBy: { createdAt: 'desc' },
      })) as Array<Record<string, unknown>>;

      const summary = { info: 0, warn: 0, block: 0 };
      for (const r of all) {
        const sev = r.severity as 'info' | 'warn' | 'block';
        if (sev in summary) summary[sev]++;
      }

      const start = (query.page - 1) * query.size;
      const pageItems = all.slice(start, start + query.size);
      return {
        total: all.length,
        summary,
        items: pageItems.map((r) => ({
          id: r.id as string,
          type: r.type as string,
          severity: r.severity as string,
          reason: r.reason as string,
          autoAction: r.autoAction as string,
          userId: (r.userId as string | null) ?? null,
          jobId: (r.jobId as string | null) ?? null,
          programId: query.programId ?? null,
          createdAt: (r.createdAt as Date) ?? new Date(),
        })),
      };
    }, { total: 0, summary: { info: 0, warn: 0, block: 0 }, items: [] });
  }

  /** DB 미가용/쿼리 실패를 흡수하고 폴백을 반환. */
  private async safe<T>(fn: () => Promise<T>, fallback: T): Promise<T> {
    try {
      return await fn();
    } catch (err) {
      this.logger.debug(
        `metric source 쿼리 실패(폴백): ${err instanceof Error ? err.message : String(err)}`,
      );
      return fallback;
    }
  }
}

function toNum(v: unknown): number {
  return typeof v === 'number' ? v : Number(v ?? 0);
}
