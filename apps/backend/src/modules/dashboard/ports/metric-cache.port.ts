/**
 * MetricCachePort (03_IMPL §M8.5.4) — 지표 핫 캐시 추상화.
 * 구현: InMemoryMetricCache(기본, Redis 없음 대응) / RedisMetricCache(실연동 어댑터).
 * 키 규칙·TTL·무효화는 §M8.5.4 를 단일 출처로 한다.
 */
export const METRIC_CACHE_PORT = Symbol('METRIC_CACHE_PORT');

export interface MetricCachePort {
  get<T>(key: string): Promise<T | null>;
  /** ttlSeconds 후 만료(0 이하면 만료 없음). */
  set<T>(key: string, value: T, ttlSeconds: number): Promise<void>;
  del(key: string): Promise<void>;
  /** prefix 로 시작하는 키 일괄 무효화(이벤트 무효화: 기관/사업 키 전체). */
  delByPrefix(prefix: string): Promise<number>;
}

/** 캐시 키 규칙: dash:metric:{agencyId}:{programId|all}:{periodType}:{periodKey} (§M8.5.4). */
export function metricCacheKey(
  agencyId: string,
  programId: string | null,
  periodType: string,
  periodKey: string,
): string {
  return `dash:metric:${agencyId}:${programId ?? 'all'}:${periodType}:${periodKey}`;
}

/** 기관/사업 단위 무효화 prefix(이벤트 수신 시 해당 (agency, program) 키 전체 삭제). */
export function metricCachePrefix(agencyId: string, programId: string | null): string {
  return `dash:metric:${agencyId}:${programId ?? 'all'}:`;
}

/** TTL 결정(§M8.5.4): realtime/daily 6분, monthly/quarterly 6시간. */
export function ttlForPeriod(periodType: string): number {
  return periodType === 'monthly' || periodType === 'quarterly' ? 6 * 60 * 60 : 6 * 60;
}
