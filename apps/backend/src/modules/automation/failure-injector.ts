import { Injectable, Logger } from '@nestjs/common';
import { AutomationFailureService } from './automation-failure.service';
import type { AutomationFailureType } from './failure-classifier';

/**
 * FailureInjector (03_IMPL §M9.10) — 강제 실패 주입 하네스.
 *
 * 5개 유형(stt/mobility/attendance/payout/welfare) 실패를 환경 플래그/테스트 훅으로 주입한다.
 * - 환경 플래그: AUTOMATION_INJECT_FAILURES="stt,payout" 처럼 부팅 시 활성 유형 지정(기본 비활성).
 * - 테스트 훅: inject(type, reason, opts) 로 단건 주입(데모/단위 테스트).
 *
 * 운영(prod)에서는 NODE_ENV 가 production 이면 환경 플래그 주입을 무시한다(안전장치).
 */
@Injectable()
export class FailureInjector {
  private readonly logger = new Logger(FailureInjector.name);

  constructor(private readonly failures: AutomationFailureService) {}

  /** 환경 플래그로 지정된 유형 목록(prod 에서는 항상 빈 목록). */
  enabledTypes(): AutomationFailureType[] {
    if (process.env.NODE_ENV === 'production') return [];
    const raw = process.env.AUTOMATION_INJECT_FAILURES ?? '';
    return raw
      .split(',')
      .map((s) => s.trim())
      .filter((s): s is AutomationFailureType =>
        ['stt', 'mobility', 'attendance', 'payout', 'welfare'].includes(s),
      );
  }

  /** 단건 강제 주입(테스트/데모). 실제 실패 경로와 동일하게 capture 를 호출한다. */
  async inject(
    type: AutomationFailureType,
    reason: string,
    opts: {
      entityType?: string;
      entityId?: string;
      detail?: Record<string, unknown>;
      idempotencyKey?: string;
      retryable?: boolean;
      correlationId?: string | null;
    } = {},
  ) {
    this.logger.warn(`강제 실패 주입: type=${type} reason=${reason}`);
    return this.failures.capture({
      type,
      entityType: opts.entityType ?? defaultEntity(type),
      entityId: opts.entityId ?? `INJECT-${type}-${Date.now()}`,
      reason,
      detail: opts.detail,
      idempotencyKey: opts.idempotencyKey,
      retryable: opts.retryable,
      correlationId: opts.correlationId ?? null,
    });
  }
}

function defaultEntity(type: AutomationFailureType): string {
  switch (type) {
    case 'stt':
      return 'voice_intent';
    case 'mobility':
      return 'mobility_plan';
    case 'attendance':
      return 'attendance_event';
    case 'payout':
      return 'payout';
    case 'welfare':
      return 'risk_signal';
  }
}
