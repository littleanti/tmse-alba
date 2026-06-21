import { Injectable } from '@nestjs/common';
import { OtpStore, OtpRecord } from '../otp-store.port';

/**
 * 최소 Redis 클라이언트 포트.
 * 실연동 시 ioredis/redis 인스턴스를 이 인터페이스에 어댑트하여 주입한다.
 * (이 환경은 Redis 가 없어 테스트에서 in-memory fake 로 대체한다.)
 */
export interface RedisLikeClient {
  /** SET key value EX ttlSec (TTL 초). */
  set(key: string, value: string, mode: 'EX', ttlSec: number): Promise<unknown>;
  get(key: string): Promise<string | null>;
  del(key: string): Promise<unknown>;
}

export const REDIS_CLIENT = Symbol('REDIS_CLIENT');

/**
 * RedisOtpStore (03_IMPL §M1.3).
 * `otp:{requestId}` 키에 JSON 직렬화된 레코드를 TTL 과 함께 저장한다.
 * incrAttempts 는 get→증가→set(남은 TTL 보존) 으로 처리한다.
 */
@Injectable()
export class RedisOtpStore implements OtpStore {
  constructor(private readonly redis: RedisLikeClient) {}

  private key(requestId: string): string {
    return `otp:${requestId}`;
  }

  async set(requestId: string, record: OtpRecord, ttlSec: number): Promise<void> {
    await this.redis.set(this.key(requestId), JSON.stringify(record), 'EX', ttlSec);
  }

  async get(requestId: string): Promise<OtpRecord | null> {
    const raw = await this.redis.get(this.key(requestId));
    if (!raw) return null;
    return JSON.parse(raw) as OtpRecord;
  }

  async incrAttempts(requestId: string): Promise<number | null> {
    const rec = await this.get(requestId);
    if (!rec) return null;
    rec.attempts += 1;
    // 남은 TTL 을 보존하여 재저장(만료시각 기준 재계산).
    const remainingSec = Math.max(1, Math.ceil((rec.expiresAt - Date.now()) / 1000));
    await this.redis.set(this.key(requestId), JSON.stringify(rec), 'EX', remainingSec);
    return rec.attempts;
  }

  async del(requestId: string): Promise<void> {
    await this.redis.del(this.key(requestId));
  }
}
