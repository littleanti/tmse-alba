import { Injectable } from '@nestjs/common';

/**
 * 번호당 OTP 레이트리밋 Port (03_IMPL §M1.6.1).
 * `assert` 가 한도 초과면 throw 하고, 통과면 카운터를 증가시킨다.
 * 실연동 시 Redis INCR + EXPIRE 로 교체(이 환경은 in-memory 슬라이딩 윈도).
 */
export interface RateLimitOptions {
  perMinute: number;
  perDay: number;
}

export interface RateLimiter {
  /** 한도 초과면 RateLimitExceededError 를 던진다. */
  assert(key: string, opts: RateLimitOptions): Promise<void>;
}

export const RATE_LIMITER = Symbol('RATE_LIMITER');

/** 레이트리밋 초과 시그널(컨트롤러에서 429 로 매핑). */
export class RateLimitExceededError extends Error {
  constructor(message = 'rate limit exceeded') {
    super(message);
    this.name = 'RateLimitExceededError';
  }
}

/**
 * InMemoryRateLimiter — 타임스탬프 슬라이딩 윈도.
 * 분/일 두 윈도를 모두 검사한다.
 */
@Injectable()
export class InMemoryRateLimiter implements RateLimiter {
  private readonly hits = new Map<string, number[]>();

  async assert(key: string, opts: RateLimitOptions): Promise<void> {
    const now = Date.now();
    const dayAgo = now - 24 * 60 * 60 * 1000;
    const minAgo = now - 60 * 1000;

    const list = (this.hits.get(key) ?? []).filter((t) => t > dayAgo);
    const inLastMinute = list.filter((t) => t > minAgo).length;

    if (inLastMinute >= opts.perMinute || list.length >= opts.perDay) {
      // 윈도 정리 결과는 보존(이번 요청은 카운트하지 않음).
      this.hits.set(key, list);
      throw new RateLimitExceededError();
    }

    list.push(now);
    this.hits.set(key, list);
  }
}
