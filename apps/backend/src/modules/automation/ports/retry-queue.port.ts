/**
 * RetryQueuePort (03_IMPL §M9.6/§M9.7.4) — 자동화 재시도 큐 추상화.
 *
 * 실 운영은 BullMQ(Redis, 지수 백오프)지만 이 환경(Redis 없음)에서는 인메모리 구현이
 * attempts/backoff/소진·멱등(jobId=idempotencyKey) 의미를 모사한다(00_BUILD_CONTEXT §1).
 */
export const RETRY_QUEUE_PORT = Symbol('RETRY_QUEUE_PORT');

export interface RetryJob {
  type: string; // 'stt'|'mobility'|... → 큐 이름 retry:{type}
  payload: Record<string, unknown>;
}

export interface RetryEnqueueOptions {
  /** 멱등 키(중복 enqueue 차단). 지급은 application_id + completion_proof_id(M6 규약). */
  idempotencyKey: string;
  attempts: number;
  backoffMs: number;
}

export type RetryJobHandler = (
  job: RetryJob,
  ctx: { attemptsMade: number; attempts: number },
) => Promise<void>;

export interface RetryQueuePort {
  setHandler(handler: RetryJobHandler): void;
  /** 잡 등록(jobId=idempotencyKey 멱등). 인메모리 구현은 즉시 동기 드레인할 수 있다. */
  enqueue(job: RetryJob, opts: RetryEnqueueOptions): Promise<void>;
  /** 미해결(대기/처리중) 잡 수 — retry_backlog 지표용. */
  backlog(): number;
}

/**
 * 지수 백오프 (03_IMPL §M9.7.4): min(2^attempt * base, 5min). 순수 함수로 테스트 가능.
 * @param attempt 1-based 시도 번호.
 */
export function expoBackoff(attempt: number, baseMs = 1000, capMs = 5 * 60 * 1000): number {
  const raw = Math.pow(2, Math.max(0, attempt - 1)) * baseMs;
  return Math.min(raw, capMs);
}
