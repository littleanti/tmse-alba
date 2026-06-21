import { Injectable } from '@nestjs/common';
import type { RedisLikeClient } from './redis-otp-store';

/**
 * InMemoryRedisClient — Redis 가 없는 이 환경에서 RedisOtpStore 를 실제 구동/테스트하기 위한
 * 최소 in-memory fake. SET ... EX(TTL) 의미를 lazy 만료로 흉내낸다.
 * 실연동 시 ioredis/redis 어댑터로 교체한다.
 */
@Injectable()
export class InMemoryRedisClient implements RedisLikeClient {
  private readonly store = new Map<string, { value: string; expiresAt: number }>();

  async set(key: string, value: string, _mode: 'EX', ttlSec: number): Promise<'OK'> {
    this.store.set(key, { value, expiresAt: Date.now() + ttlSec * 1000 });
    return 'OK';
  }

  async get(key: string): Promise<string | null> {
    const entry = this.store.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.store.delete(key);
      return null;
    }
    return entry.value;
  }

  async del(key: string): Promise<number> {
    return this.store.delete(key) ? 1 : 0;
  }
}
