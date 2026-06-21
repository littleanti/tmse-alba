import { Injectable, Logger } from '@nestjs/common';
import type {
  ReminderJob,
  ReminderKind,
  ReminderQueuePort,
} from '../ports/reminder-queue.port';

/**
 * InMemoryReminderQueueAdapter (03_IMPL §M7.5.5) — BullMQ 전 in-memory 스텁.
 * 노쇼 예방 D-1/D-0 알림을 (applicationId, kind) 키로 멱등 등록한다.
 * 본 마일스톤 범위는 "등록"까지(실 발송 워커는 스케줄러/M9 소유).
 */
@Injectable()
export class InMemoryReminderQueueAdapter implements ReminderQueuePort {
  private readonly logger = new Logger(InMemoryReminderQueueAdapter.name);
  private readonly queued = new Map<string, ReminderJob>(); // `${appId}:${kind}` → job

  async add(applicationId: string, kind: ReminderKind, delayMs: number): Promise<void> {
    const key = `${applicationId}:${kind}`;
    this.queued.set(key, { applicationId, kind, runAt: Date.now() + delayMs }); // 멱등 덮어쓰기
    this.logger.log(`reminder.add applicationId=${applicationId} kind=${kind} delayMs=${delayMs}`);
  }

  async jobs(): Promise<readonly ReminderJob[]> {
    return [...this.queued.values()];
  }
}
