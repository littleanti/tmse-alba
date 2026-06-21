/**
 * PayoutQueuePort (03_IMPL §M6.8) — 'payout-request' 재시도 큐 추상화.
 * 실 운영은 BullMQ(지수 백오프)지만, 이 환경(Redis 없음)에서는 인메모리 구현이
 * BullMQ 의 attempts/backoff/소진 의미를 모사한다(03_IMPL §M6.8, 00_BUILD_CONTEXT §1).
 *
 * jobId=idempotencyKey 로 멱등 등록(중복 enqueue 무시). 처리 핸들러는 setHandler 로 주입한다.
 */
export const PAYOUT_QUEUE_PORT = Symbol('PAYOUT_QUEUE_PORT');

export interface PayoutJobData {
  payoutId: string;
}

export interface PayoutJobContext {
  /** 지금까지 시도한 횟수(0-based, BullMQ job.attemptsMade 의미). */
  attemptsMade: number;
  /** 총 허용 시도 횟수(BullMQ opts.attempts). */
  attempts: number;
}

/** 큐 잡 처리 핸들러. 성공 시 정상 반환, 재시도가 필요하면 throw. */
export type PayoutJobHandler = (data: PayoutJobData, ctx: PayoutJobContext) => Promise<void>;

export interface PayoutQueueOptions {
  jobId: string; // 멱등 키(= idempotencyKey)
  attempts: number; // 최대 시도 횟수
  backoffMs: number; // 지수 백오프 기준 지연(의미 모사용)
}

export interface PayoutQueuePort {
  /** 잡 처리 핸들러 등록(프로세서가 부팅 시 1회 호출). */
  setHandler(handler: PayoutJobHandler): void;
  /** 'payout-request' 잡 등록(jobId 멱등). 인메모리 구현은 즉시 동기 드레인할 수 있다. */
  add(data: PayoutJobData, opts: PayoutQueueOptions): Promise<void>;
}
