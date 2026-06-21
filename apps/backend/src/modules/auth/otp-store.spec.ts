import { InMemoryOtpStore } from './adapters/in-memory-otp-store';
import { RedisOtpStore } from './adapters/redis-otp-store';
import { InMemoryRedisClient } from './adapters/in-memory-redis-client';
import { OTP_TTL_SEC } from './otp-store.port';
import { hashOtpCode } from './auth.util';

function makeRecord(over: Partial<Record<string, unknown>> = {}) {
  return {
    phone: '+821012345678',
    salt: 'req-1',
    codeHash: hashOtpCode('000000', 'req-1'),
    attempts: 0,
    expiresAt: Date.now() + OTP_TTL_SEC * 1000,
    ...over,
  } as never;
}

describe.each([
  ['InMemoryOtpStore', () => new InMemoryOtpStore()],
  ['RedisOtpStore', () => new RedisOtpStore(new InMemoryRedisClient())],
])('%s', (_name, make) => {
  it('(c) 코드 평문 비저장 — 해시만 보관, TTL 동작', async () => {
    const store = make();
    const rec = makeRecord();
    await store.set('r1', rec, OTP_TTL_SEC);
    const got = await store.get('r1');
    expect(got).not.toBeNull();
    expect(got!.codeHash).toMatch(/^[0-9a-f]{64}$/);
    // 저장된 어떤 값에도 평문 코드가 없어야 한다.
    expect(JSON.stringify(got)).not.toContain('000000');
  });

  it('TTL 0 이면 즉시 만료(get → null)', async () => {
    const store = make();
    await store.set('r2', makeRecord(), 0);
    // ttl 0 → 만료 시각이 과거이거나 현재. 약간의 시간 경과 보장.
    await new Promise((res) => setTimeout(res, 5));
    expect(await store.get('r2')).toBeNull();
  });

  it('incrAttempts 가 시도수를 누적한다', async () => {
    const store = make();
    await store.set('r3', makeRecord(), OTP_TTL_SEC);
    expect(await store.incrAttempts('r3')).toBe(1);
    expect(await store.incrAttempts('r3')).toBe(2);
    const got = await store.get('r3');
    expect(got!.attempts).toBe(2);
  });

  it('del 후 조회는 null (1회용 소비)', async () => {
    const store = make();
    await store.set('r4', makeRecord(), OTP_TTL_SEC);
    await store.del('r4');
    expect(await store.get('r4')).toBeNull();
  });

  it('없는 키 incrAttempts → null', async () => {
    const store = make();
    expect(await store.incrAttempts('nope')).toBeNull();
  });
});
