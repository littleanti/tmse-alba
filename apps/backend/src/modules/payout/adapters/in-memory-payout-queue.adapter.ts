import { Injectable, Logger } from '@nestjs/common';
import {
  type PayoutQueuePort,
  type PayoutJobData,
  type PayoutJobHandler,
  type PayoutQueueOptions,
} from '../ports/payout-queue.port';

/**
 * InMemoryPayoutQueueAdapter (03_IMPL §M6.8) — BullMQ 전 인메모리 구현.
 * BullMQ 의 attempts/backoff/소진 의미를 모사한다(Redis 없음, 00_BUILD_CONTEXT §1):
 * - jobId(=idempotencyKey) 멱등: 동일 jobId 가 처리 중/대기면 중복 add 무시.
 * - 핸들러가 throw 하면 attemptsMade 를 올려 재투입, opts.attempts 소진까지 반복.
 * - 백오프는 지연 의미만 모사(테스트 결정성을 위해 실제 sleep 은 backoffMs<=0 이면 생략).
 *
 * 처리 자체는 add 호출 시 동기적으로 드레인한다(데모/테스트에서 워커 폴링 없이 결과 확인).
 */
@Injectable()
export class InMemoryPayoutQueueAdapter implements PayoutQueuePort {
  private readonly logger = new Logger(InMemoryPayoutQueueAdapter.name);
  private handler: PayoutJobHandler | null = null;
  private readonly inflight = new Set<string>(); // 처리 중 jobId(멱등)

  setHandler(handler: PayoutJobHandler): void {
    this.handler = handler;
  }

  async add(data: PayoutJobData, opts: PayoutQueueOptions): Promise<void> {
    if (this.inflight.has(opts.jobId)) {
      this.logger.debug(`payout-request 멱등 무시(이미 처리 중) jobId=${opts.jobId}`);
      return;
    }
    if (!this.handler) {
      this.logger.warn(`payout-request 핸들러 미등록 — 잡 보류 jobId=${opts.jobId}`);
      return;
    }
    this.inflight.add(opts.jobId);
    try {
      await this.drain(data, opts);
    } finally {
      this.inflight.delete(opts.jobId);
    }
  }

  /** attempts 소진까지 핸들러를 재투입한다(BullMQ 재시도 모사). */
  private async drain(data: PayoutJobData, opts: PayoutQueueOptions): Promise<void> {
    const handler = this.handler!;
    for (let attemptsMade = 0; attemptsMade < opts.attempts; attemptsMade++) {
      try {
        await handler(data, { attemptsMade, attempts: opts.attempts });
        return; // 성공 → 종료
      } catch (err) {
        const last = attemptsMade >= opts.attempts - 1;
        this.logger.warn(
          `payout-request 시도 실패 jobId=${opts.jobId} attempt=${attemptsMade + 1}/${opts.attempts} last=${last}: ${
            err instanceof Error ? err.message : String(err)
          }`,
        );
        if (last) return; // 소진 → 핸들러가 이미 held 로 전이했다(throw 안 함). 여기서 종료.
        if (opts.backoffMs > 0) {
          const delay = opts.backoffMs * Math.pow(2, attemptsMade); // 지수 백오프 의미
          await new Promise((r) => setTimeout(r, delay));
        }
      }
    }
  }
}
