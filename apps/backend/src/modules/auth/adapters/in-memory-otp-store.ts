import { Injectable } from '@nestjs/common';
import {
  OtpStore,
  OtpRecord,
} from '../otp-store.port';

/**
 * InMemoryOtpStore — DB/Redis 가 없는 환경 및 단위/통합 테스트용 구현.
 * 만료(TTL)는 expiresAt 시각 비교로 lazy 만료한다(저장 시 ttlSec 으로 expiresAt 설정).
 */
@Injectable()
export class InMemoryOtpStore implements OtpStore {
  private readonly map = new Map<string, OtpRecord & { ttlExpiresAt: number }>();

  async set(requestId: string, record: OtpRecord, ttlSec: number): Promise<void> {
    this.map.set(requestId, { ...record, ttlExpiresAt: Date.now() + ttlSec * 1000 });
  }

  async get(requestId: string): Promise<OtpRecord | null> {
    const rec = this.map.get(requestId);
    if (!rec) return null;
    if (Date.now() > rec.ttlExpiresAt) {
      // Redis TTL 만료와 동등: 키 자체가 사라진다(→ 호출부에서 404).
      this.map.delete(requestId);
      return null;
    }
    const { ttlExpiresAt: _ttl, ...record } = rec;
    return record;
  }

  async incrAttempts(requestId: string): Promise<number | null> {
    const rec = this.map.get(requestId);
    if (!rec) return null;
    if (Date.now() > rec.ttlExpiresAt) {
      this.map.delete(requestId);
      return null;
    }
    rec.attempts += 1;
    return rec.attempts;
  }

  async del(requestId: string): Promise<void> {
    this.map.delete(requestId);
  }
}
