import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  METRIC_CACHE_PORT,
  metricCacheKey,
  metricCachePrefix,
  ttlForPeriod,
  type MetricCachePort,
} from '../ports/metric-cache.port';
import { DashboardMetricRepository } from '../dashboard-metric.repository';
import { MetricCalculatorService } from './metric-calculator.service';
import type { MetricBundle } from '../domain/metrics.calc';
import { periodKey, type Period } from '../domain/period';

export interface CachedMetrics {
  bundle: MetricBundle;
  ruleVersion: string | null;
  cache: { hit: boolean; staleSeconds: number };
  generatedAt: string;
}

/**
 * MetricCacheService (03_IMPL §M8.5.4) — 지표 조회 계층화.
 *
 * 계층: 캐시(핫) → 미스 시 DashboardMetric 스냅샷 → 미스 시 원천 직접 집계(동기) → 두 곳 모두 갱신.
 * 무효화: Payout.failed/paid, RiskSignal block 이벤트 수신 시 (agency, program) prefix 키 삭제 →
 *         다음 조회 시 동기 재산출 후 재캐시(테스트 §M8.11 "캐시 무효화").
 */
@Injectable()
export class MetricCacheService {
  private readonly logger = new Logger(MetricCacheService.name);
  /**
   * 이벤트 무효화된 스코프(agency:program prefix). 무효화 직후 첫 조회는 스냅샷을 신뢰하지 않고
   * 원천 동기 재산출하도록 강제한다(§M8.5.4 "무효화→다음 조회 시 동기 재산출").
   */
  private readonly invalidatedScopes = new Set<string>();

  constructor(
    @Inject(METRIC_CACHE_PORT) private readonly cache: MetricCachePort,
    private readonly repo: DashboardMetricRepository,
    private readonly calculator: MetricCalculatorService,
  ) {}

  /** 캐시 우선 지표 조회. 미스 시 스냅샷/원천 폴백 후 재캐시. */
  async getMetrics(
    agencyId: string,
    programId: string | null,
    period: Period,
  ): Promise<CachedMetrics> {
    const key = metricCacheKey(agencyId, programId, period.type, periodKey(period));
    const cached = await this.cache.get<CachedPayload>(key);
    if (cached) {
      const staleSeconds = Math.max(0, Math.floor((Date.now() - cached.cachedAt) / 1000));
      return {
        bundle: cached.bundle,
        ruleVersion: cached.ruleVersion,
        cache: { hit: true, staleSeconds },
        generatedAt: cached.generatedAt,
      };
    }

    // 무효화된 스코프는 스냅샷을 건너뛰고 원천 동기 재산출(이벤트 무효화 즉시성 보장).
    const scope = metricCachePrefix(agencyId, programId);
    const forceRecompute = this.invalidatedScopes.has(scope);

    // 미스: (무효화 아님 + 스냅샷 존재) 시 스냅샷 → 그 외 원천 동기 집계.
    const snapshot = forceRecompute
      ? null
      : await this.repo.findSnapshot(agencyId, programId, period);
    let bundle: MetricBundle;
    let ruleVersion: string | null;
    if (snapshot) {
      bundle = snapshot;
      ruleVersion = null;
    } else {
      const computed = await this.calculator.computeAll(agencyId, programId, period);
      bundle = computed.bundle;
      ruleVersion = computed.ruleVersion;
      // 스냅샷도 즉시 갱신(다음 조회 폴백 비용 절감).
      await this.repo.upsertBundle(agencyId, programId, period, bundle, ruleVersion);
      this.invalidatedScopes.delete(scope);
    }

    const generatedAt = new Date().toISOString();
    const payload: CachedPayload = {
      bundle,
      ruleVersion,
      generatedAt,
      cachedAt: Date.now(),
    };
    await this.cache.set(key, payload, ttlForPeriod(period.type));
    return { bundle, ruleVersion, cache: { hit: false, staleSeconds: 0 }, generatedAt };
  }

  /** 이벤트 무효화: (agency, program) 키 묶음 삭제 + 다음 조회 강제 재산출 플래그. */
  async invalidate(agencyId: string, programId: string | null): Promise<void> {
    const removed = await this.cache.delByPrefix(metricCachePrefix(agencyId, programId));
    this.invalidatedScopes.add(metricCachePrefix(agencyId, programId));
    // 사업 단위 무효화 시 기관 전체 롤업 캐시도 영향 → 함께 무효화.
    if (programId) {
      await this.cache.delByPrefix(metricCachePrefix(agencyId, null));
      this.invalidatedScopes.add(metricCachePrefix(agencyId, null));
    }
    this.logger.debug(`cache invalidate agency=${agencyId} program=${programId ?? 'all'} removed=${removed}`);
  }
}

interface CachedPayload {
  bundle: MetricBundle;
  ruleVersion: string | null;
  generatedAt: string;
  cachedAt: number;
}
