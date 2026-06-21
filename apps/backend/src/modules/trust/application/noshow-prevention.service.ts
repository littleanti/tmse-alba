import { Inject, Injectable } from '@nestjs/common';
import { RiskService } from './risk.service';
import { REMINDER_QUEUE_PORT, type ReminderQueuePort } from '../ports/reminder-queue.port';
import type { RiskSignalRow } from '../entities/risk-signal.entity';

/** D-1 알림 기준 시각(전날 18:00). D-0 알림은 시작 N시간 전. */
export const D0_HOURS_BEFORE = 2;

export interface ConfirmedApplication {
  applicationId: string;
  userId: string;
  jobId: string | null;
  startAt: Date;
}

/**
 * NoshowPreventionService (03_IMPL §M7.5.5, PRD §11.1) — 노쇼 예방.
 *
 * - onConfirmed: application.confirmed 시 D-1(전날 18:00)·D-0(시작 D0_HOURS_BEFORE 시간 전) 알림 잡 등록(T9).
 *   delay 는 now 기준 ms. 과거 시각이면 0 으로 클램프(즉시).
 * - onBoardingTimeout: 미탑승 감지 → no_boarding_detected 신호(트리거 alt_search 는 RISK_RULES → RiskAction)(T10).
 */
@Injectable()
export class NoshowPreventionService {
  constructor(
    private readonly risk: RiskService,
    @Inject(REMINDER_QUEUE_PORT) private readonly queue: ReminderQueuePort,
  ) {}

  /** 확정 시 D-1/D-0 알림 잡 2건 등록(03_IMPL §M7.5.5). */
  async onConfirmed(app: ConfirmedApplication): Promise<void> {
    const start = app.startAt.getTime();
    const now = Date.now();

    // D-1: 전날 18:00.
    const d1 = new Date(app.startAt);
    d1.setDate(d1.getDate() - 1);
    d1.setHours(18, 0, 0, 0);
    await this.queue.add(app.applicationId, 'D-1', clampDelay(d1.getTime() - now));

    // D-0: 시작 D0_HOURS_BEFORE 시간 전.
    const d0 = start - D0_HOURS_BEFORE * 3600 * 1000;
    await this.queue.add(app.applicationId, 'D-0', clampDelay(d0 - now));
  }

  /** 미탑승 감지(M5 timeout) → 위험 신호 + (규칙상) 대체 탐색 트리거(03_IMPL §M7.5.5). */
  async onBoardingTimeout(
    userId: string,
    jobId: string | null,
  ): Promise<RiskSignalRow> {
    return this.risk.raise({ userId, jobId, reason: 'no_boarding_detected' });
  }
}

/** 음수 delay(이미 지난 시각)는 0(즉시)으로 클램프. */
function clampDelay(ms: number): number {
  return ms > 0 ? ms : 0;
}
