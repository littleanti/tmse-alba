import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { MetricBundle, MetricKey, MetricValue } from './domain/metrics.calc';
import { METRIC_KEYS } from './domain/metrics.calc';
import type { Period } from './domain/period';

/**
 * DashboardMetricRepository (03_IMPL §M8.3) — 소유 테이블 dashboard_metric 접근 캡슐화.
 *
 * 멱등 upsert: (agency_id, program_id, metric_key, period_type, period_start, period_end) 유니크.
 * program_id NULL(기관 전체 롤업)도 partial unique index 로 멱등. Prisma upsert 의
 * 복합 유니크 where 로 같은 기간 2회 롤업 시 행이 중복되지 않는다(테스트 §M8.11 "멱등 롤업").
 *
 * DB 없는 환경(00_BUILD_CONTEXT §5)에서도 깨지지 않도록 프로세스 메모리 스토어를 폴백으로 둔다.
 */
@Injectable()
export class DashboardMetricRepository {
  private readonly logger = new Logger(DashboardMetricRepository.name);
  /** key = uniqueKey(...) → 저장 행. DB 미가용 시 멱등성을 메모리로 보존. */
  private readonly mem = new Map<string, StoredMetric>();

  constructor(private readonly prisma: PrismaService) {}

  /** 한 기간의 지표 묶음을 멱등 upsert(스냅샷 갱신). */
  async upsertBundle(
    agencyId: string,
    programId: string | null,
    period: Period,
    bundle: MetricBundle,
    ruleVersion: string | null,
  ): Promise<void> {
    for (const key of METRIC_KEYS) {
      const mv = bundle[key];
      await this.upsertOne(agencyId, programId, period, key, mv, ruleVersion);
    }
  }

  private async upsertOne(
    agencyId: string,
    programId: string | null,
    period: Period,
    metricKey: MetricKey,
    mv: MetricValue,
    ruleVersion: string | null,
  ): Promise<void> {
    const k = uniqueKey(agencyId, programId, metricKey, period);
    const stored: StoredMetric = {
      agencyId,
      programId,
      metricKey,
      metricValue: mv.value,
      numerator: mv.numerator,
      denominator: mv.denominator,
      periodType: period.type,
      periodStart: period.start,
      periodEnd: period.end,
      ruleVersion,
      generatedAt: new Date(),
    };
    this.mem.set(k, stored);
    try {
      // program_id NULL 여부에 따라 partial unique index 가 다르므로 findFirst→update|create 로 멱등 보장.
      const existing = await this.prisma.dashboardMetric.findFirst({
        where: {
          agencyId,
          programId: programId ?? null,
          metricKey,
          periodType: period.type,
          periodStart: period.start,
          periodEnd: period.end,
        },
        select: { id: true },
      });
      if (existing) {
        await this.prisma.dashboardMetric.update({
          where: { id: existing.id },
          data: {
            metricValue: mv.value,
            numerator: mv.numerator ?? null,
            denominator: mv.denominator ?? null,
            ruleVersion: ruleVersion ?? undefined,
            generatedAt: stored.generatedAt,
          },
        });
      } else {
        await this.prisma.dashboardMetric.create({
          data: {
            agencyId,
            programId: programId ?? undefined,
            metricKey,
            metricValue: mv.value,
            numerator: mv.numerator ?? null,
            denominator: mv.denominator ?? null,
            periodType: period.type,
            periodStart: period.start,
            periodEnd: period.end,
            ruleVersion: ruleVersion ?? undefined,
          },
        });
      }
    } catch (err) {
      this.logger.debug(
        `dashboard_metric upsert 실패(메모리 유지): ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  /** 스냅샷 조회: 한 (agency, program, period) 의 지표 묶음. 없으면 null. */
  async findSnapshot(
    agencyId: string,
    programId: string | null,
    period: Period,
  ): Promise<MetricBundle | null> {
    const fromDb = await this.findSnapshotFromDb(agencyId, programId, period);
    if (fromDb) return fromDb;
    return this.findSnapshotFromMem(agencyId, programId, period);
  }

  private async findSnapshotFromDb(
    agencyId: string,
    programId: string | null,
    period: Period,
  ): Promise<MetricBundle | null> {
    try {
      const rows = (await this.prisma.dashboardMetric.findMany({
        where: {
          agencyId,
          programId: programId ?? null,
          periodType: period.type,
          periodStart: period.start,
          periodEnd: period.end,
        },
      })) as Array<Record<string, unknown>>;
      if (rows.length === 0) return null;
      return rowsToBundle(rows.map(dbRowToStored));
    } catch {
      return null;
    }
  }

  private findSnapshotFromMem(
    agencyId: string,
    programId: string | null,
    period: Period,
  ): MetricBundle | null {
    const rows: StoredMetric[] = [];
    for (const key of METRIC_KEYS) {
      const k = uniqueKey(agencyId, programId, key, period);
      const r = this.mem.get(k);
      if (r) rows.push(r);
    }
    if (rows.length === 0) return null;
    return rowsToBundle(rows);
  }

  /** 테스트/디버그: 저장 행 수(멱등성 단언용). */
  countStored(): number {
    return this.mem.size;
  }
}

export interface StoredMetric {
  agencyId: string;
  programId: string | null;
  metricKey: string;
  metricValue: number;
  numerator: number | null;
  denominator: number | null;
  periodType: string;
  periodStart: Date;
  periodEnd: Date;
  ruleVersion: string | null;
  generatedAt: Date;
}

function toNum(v: unknown): number {
  return typeof v === 'number' ? v : Number(v ?? 0);
}

function toNumOrNull(v: unknown): number | null {
  return v == null ? null : toNum(v);
}

function dbRowToStored(r: Record<string, unknown>): StoredMetric {
  return {
    agencyId: r.agencyId as string,
    programId: (r.programId as string | null) ?? null,
    metricKey: r.metricKey as string,
    metricValue: toNum(r.metricValue),
    numerator: toNumOrNull(r.numerator),
    denominator: toNumOrNull(r.denominator),
    periodType: r.periodType as string,
    periodStart: r.periodStart as Date,
    periodEnd: r.periodEnd as Date,
    ruleVersion: (r.ruleVersion as string | null) ?? null,
    generatedAt: (r.generatedAt as Date) ?? new Date(),
  };
}

function rowsToBundle(rows: StoredMetric[]): MetricBundle {
  const byKey = new Map<string, StoredMetric>();
  for (const r of rows) byKey.set(r.metricKey, r);
  const bundle = {} as MetricBundle;
  for (const key of METRIC_KEYS) {
    const r = byKey.get(key);
    bundle[key] = r
      ? { value: r.metricValue, numerator: r.numerator, denominator: r.denominator }
      : { value: 0, numerator: null, denominator: null };
  }
  return bundle;
}

function iso(d: Date): string {
  return d instanceof Date ? d.toISOString() : new Date(d).toISOString();
}

/** 멱등 좌표 키(메모리 폴백 멱등성 = DB 유니크 제약과 동일 의미). */
function uniqueKey(
  agencyId: string,
  programId: string | null,
  metricKey: string,
  period: Period,
): string {
  return [
    agencyId,
    programId ?? 'all',
    metricKey,
    period.type,
    iso(period.start),
    iso(period.end),
  ].join('|');
}
