/**
 * ReverifyQueuePort (03_IMPL §M5.6.4) — pending_auto_retry 재평가 큐(주입).
 * 본 마일스톤은 in-memory 스텁. 실 운영은 BullMQ(M0/M6) 어댑터로 교체.
 * jobId=applicationId 로 동일 신청 재평가 중복 등록을 멱등 처리한다.
 */
export const REVERIFY_QUEUE_PORT = Symbol('REVERIFY_QUEUE_PORT');

export interface ReverifyQueuePort {
  /** 재평가 예약. delayMs 후 reverify 를 수행한다(스텁은 등록만 기록). */
  enqueue(applicationId: string, delayMs: number): Promise<void>;
  /** 현재 큐에 등록된 신청 id 집합(테스트/계측용). */
  pending(): Promise<readonly string[]>;
}
