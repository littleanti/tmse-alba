import { Injectable, Logger } from '@nestjs/common';
import type { MetricCachePort } from '../ports/metric-cache.port';

/**
 * RedisLike — 실 Redis 클라이언트(ioredis 등)의 최소 인터페이스.
 * 실연동 시 이 형태의 클라이언트를 생성자에 주입한다.
 */
export interface RedisLike {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, mode: 'EX', ttl: number): Promise<unknown>;
  set(key: string, value: string): Promise<unknown>;
  del(...keys: string[]): Promise<number>;
  keys(pattern: string): Promise<string[]>;
}

/**
 * RedisMetricCache (03_IMPL §M8.5.4) — 실연동 어댑터(핫 캐시).
 *
 * 이 환경은 Redis 가 없으므로 기본 주입은 InMemoryMetricCache 이며, 본 어댑터는
 * RedisLike 클라이언트를 주입받았을 때만 활성화되는 교체용 구현이다(키 규칙·TTL·무효화 동일 계약).
 * delByPrefix 는 KEYS 패턴 매칭으로 (agency, program) 키 묶음을 일괄 삭제한다.
 */
@Injectable()
export class RedisMetricCacheAdapter implements MetricCachePort {
  private readonly logger = new Logger(RedisMetricCacheAdapter.name);

  constructor(private readonly redis: RedisLike) {}

  async get<T>(key: string): Promise<T | null> {
    const raw = await this.redis.get(key);
    if (raw == null) return null;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }

  async set<T>(key: string, value: T, ttlSeconds: number): Promise<void> {
    const raw = JSON.stringify(value);
    if (ttlSeconds > 0) {
      await this.redis.set(key, raw, 'EX', ttlSeconds);
    } else {
      await this.redis.set(key, raw);
    }
  }

  async del(key: string): Promise<void> {
    await this.redis.del(key);
  }

  async delByPrefix(prefix: string): Promise<number> {
    const keys = await this.redis.keys(`${prefix}*`);
    if (keys.length === 0) return 0;
    return this.redis.del(...keys);
  }
}
