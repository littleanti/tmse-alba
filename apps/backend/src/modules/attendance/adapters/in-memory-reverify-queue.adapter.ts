import { Injectable, Logger } from '@nestjs/common';
import type { ReverifyQueuePort } from '../ports/reverify-queue.port';

/**
 * InMemoryReverifyQueueAdapter (03_IMPL §M5.6.4) — BullMQ 전 in-memory 스텁.
 * pending_auto_retry 신청을 jobId=applicationId 로 멱등 등록한다. 실 운영은 BullMQ 로 교체.
 * 본 마일스톤 범위는 "등록"까지(실 재실행 워커는 M6/스케줄러 소유).
 */
@Injectable()
export class InMemoryReverifyQueueAdapter implements ReverifyQueuePort {
  private readonly logger = new Logger(InMemoryReverifyQueueAdapter.name);
  private readonly queued = new Map<string, number>(); // applicationId → 예약 실행 epoch ms

  async enqueue(applicationId: string, delayMs: number): Promise<void> {
    const runAt = Date.now() + delayMs;
    this.queued.set(applicationId, runAt); // jobId=applicationId 멱등(덮어쓰기)
    this.logger.log(`reverify.enqueue applicationId=${applicationId} delayMs=${delayMs}`);
  }

  async pending(): Promise<readonly string[]> {
    return [...this.queued.keys()];
  }
}
