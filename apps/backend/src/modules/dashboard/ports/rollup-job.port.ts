/**
 * RollupJobPort (03_IMPL §M8.5.1) — 집계 롤업 잡 스케줄러 추상화.
 * 실연동: BullMQ 반복 잡(5분 주기 + 일/월 경계). MVP: InMemoryRollupScheduler(주기/경계 의미 모사).
 * 비즈니스(MetricRollupService.runRollup)는 스케줄러 구현과 무관하게 동일하게 호출된다.
 */
export const ROLLUP_JOB_PORT = Symbol('ROLLUP_JOB_PORT');

export type RollupTrigger = 'interval' | 'daily_boundary' | 'monthly_boundary';

export interface RollupJobPort {
  /** 반복 잡 등록(핸들러는 트리거 종류를 받아 적절한 기간을 롤업). */
  register(handler: (trigger: RollupTrigger) => Promise<void>): void;
  /** 스케줄러 시작(MVP: 타이머 미가동, 의미만 등록). */
  start(): void;
  /** 스케줄러 중지. */
  stop(): void;
  /** 테스트/수동: 한 틱을 즉시 트리거. */
  tick(trigger: RollupTrigger): Promise<void>;
}
