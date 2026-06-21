import { Injectable, Logger } from '@nestjs/common';
import type { RollupJobPort, RollupTrigger } from '../ports/rollup-job.port';

/**
 * InMemoryRollupScheduler (03_IMPL §M8.5.1) — BullMQ 반복 잡 의미 모사.
 *
 * 실연동: BullMQ repeat job(5분 주기 + 일/월 경계). 이 환경(Redis 없음)에서는 타이머를
 * 실제로 가동하지 않고(부트 안정성), register/tick 으로 트리거 의미만 보존한다.
 * 테스트/데모는 tick() 으로 한 틱을 즉시 구동해 멱등 upsert·롤업 동작을 검증한다.
 */
@Injectable()
export class InMemoryRollupSchedulerAdapter implements RollupJobPort {
  private readonly logger = new Logger(InMemoryRollupSchedulerAdapter.name);
  private handler: ((trigger: RollupTrigger) => Promise<void>) | null = null;
  private running = false;

  register(handler: (trigger: RollupTrigger) => Promise<void>): void {
    this.handler = handler;
  }

  start(): void {
    this.running = true;
    this.logger.log(
      'rollup scheduler 등록(5분 주기 + 일/월 경계 의미). 실 타이머는 Redis/BullMQ 도입 시 활성화.',
    );
  }

  stop(): void {
    this.running = false;
  }

  async tick(trigger: RollupTrigger): Promise<void> {
    if (!this.handler) {
      this.logger.warn('rollup handler 미등록 — tick 무시');
      return;
    }
    await this.handler(trigger);
  }

  isRunning(): boolean {
    return this.running;
  }
}
