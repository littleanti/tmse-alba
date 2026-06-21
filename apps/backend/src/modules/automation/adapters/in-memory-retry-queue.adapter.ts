import { Injectable, Logger } from '@nestjs/common';
import {
  type RetryQueuePort,
  type RetryJob,
  type RetryJobHandler,
  type RetryEnqueueOptions,
} from '../ports/retry-queue.port';

/**
 * InMemoryRetryQueueAdapter (03_IMPL §M9.7.4) — BullMQ 전 인메모리 구현.
 *
 * - jobId(=idempotencyKey) 멱등: 동일 키가 처리 중이면 중복 enqueue 무시(T-4 중복 적재 차단).
 * - 핸들러가 throw 하면 attemptsMade 증가 후 재투입, opts.attempts 소진까지 반복(지수 백오프 의미).
 * - 백오프는 backoffMs<=0 이면 실제 sleep 생략(테스트 결정성).
 * - 처리는 enqueue 시 동기 드레인(워커 폴링 없이 결과 확인).
 */
@Injectable()
export class InMemoryRetryQueueAdapter implements RetryQueuePort {
  private readonly logger = new Logger(InMemoryRetryQueueAdapter.name);
  private handler: RetryJobHandler | null = null;
  private readonly inflight = new Set<string>();
  private pending = 0;

  setHandler(handler: RetryJobHandler): void {
    this.handler = handler;
  }

  async enqueue(job: RetryJob, opts: RetryEnqueueOptions): Promise<void> {
    if (this.inflight.has(opts.idempotencyKey)) {
      this.logger.debug(`retry 멱등 무시(처리 중) key=${opts.idempotencyKey}`);
      return;
    }
    if (!this.handler) {
      this.logger.warn(`retry 핸들러 미등록 — 잡 보류 key=${opts.idempotencyKey}`);
      return;
    }
    this.inflight.add(opts.idempotencyKey);
    this.pending += 1;
    try {
      await this.drain(job, opts);
    } finally {
      this.inflight.delete(opts.idempotencyKey);
      this.pending = Math.max(0, this.pending - 1);
    }
  }

  backlog(): number {
    return this.pending;
  }

  private async drain(job: RetryJob, opts: RetryEnqueueOptions): Promise<void> {
    const handler = this.handler!;
    for (let attemptsMade = 0; attemptsMade < opts.attempts; attemptsMade++) {
      try {
        await handler(job, { attemptsMade, attempts: opts.attempts });
        return; // 성공
      } catch (err) {
        const last = attemptsMade >= opts.attempts - 1;
        this.logger.warn(
          `retry 시도 실패 key=${opts.idempotencyKey} attempt=${attemptsMade + 1}/${opts.attempts} last=${last}: ${
            err instanceof Error ? err.message : String(err)
          }`,
        );
        if (last) return; // 소진 → 핸들러가 escalate/held 처리
        if (opts.backoffMs > 0) {
          await new Promise((r) => setTimeout(r, opts.backoffMs * Math.pow(2, attemptsMade)));
        }
      }
    }
  }
}
