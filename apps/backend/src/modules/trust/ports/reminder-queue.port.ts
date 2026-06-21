/**
 * ReminderQueuePort (03_IMPL §M7.5.5) — 노쇼 예방 D-1/D-0 알림 스케줄 큐(주입).
 * 본 마일스톤은 in-memory 스텁(BullMQ 전). 실 운영은 BullMQ delayed job 으로 교체.
 * (appId, kind) 로 멱등 등록해 확정 1건당 D-1/D-0 각 1잡만 남도록 한다.
 */
export const REMINDER_QUEUE_PORT = Symbol('REMINDER_QUEUE_PORT');

export type ReminderKind = 'D-1' | 'D-0';

export interface ReminderJob {
  applicationId: string;
  kind: ReminderKind;
  /** 예약 실행 epoch ms(now + delay). */
  runAt: number;
}

export interface ReminderQueuePort {
  /** 알림 잡 예약(delayMs 후). (applicationId, kind) 멱등. */
  add(applicationId: string, kind: ReminderKind, delayMs: number): Promise<void>;
  /** 등록된 잡 목록(테스트/계측용). */
  jobs(): Promise<readonly ReminderJob[]>;
}
