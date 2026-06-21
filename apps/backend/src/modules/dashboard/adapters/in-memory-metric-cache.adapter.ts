import { Injectable } from '@nestjs/common';
import type { MetricCachePort } from '../ports/metric-cache.port';

interface Entry {
  value: unknown;
  expiresAt: number | null; // epoch ms, null = 무만료
}

/**
 * InMemoryMetricCache (03_IMPL §M8.9) — Redis 없음 대응 기본 캐시 구현.
 * 키 규칙·TTL·무효화 의미는 RedisMetricCache 와 동일하다(포트 계약). 단일 프로세스 Map 기반.
 */
@Injectable()
export class InMemoryMetricCacheAdapter implements MetricCachePort {
  private readonly store = new Map<string, Entry>();

  async get<T>(key: string): Promise<T | null> {
    const e = this.store.get(key);
    if (!e) return null;
    if (e.expiresAt != null && Date.now() >= e.expiresAt) {
      this.store.delete(key);
      return null;
    }
    return e.value as T;
  }

  async set<T>(key: string, value: T, ttlSeconds: number): Promise<void> {
    this.store.set(key, {
      value,
      expiresAt: ttlSeconds > 0 ? Date.now() + ttlSeconds * 1000 : null,
    });
  }

  async del(key: string): Promise<void> {
    this.store.delete(key);
  }

  async delByPrefix(prefix: string): Promise<number> {
    let n = 0;
    for (const k of [...this.store.keys()]) {
      if (k.startsWith(prefix)) {
        this.store.delete(k);
        n++;
      }
    }
    return n;
  }
}
