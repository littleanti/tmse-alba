import { Injectable, Logger } from '@nestjs/common';
import {
  type PayoutGateway,
  type PayoutSendRequest,
  type PayoutSendResult,
} from '../ports/payout-gateway.port';

/** 시드 가능한 결과(테스트/데모용). idempotencyKey 별로 override. */
export interface SeededOutcome {
  ok: boolean;
  retryable?: boolean;
  failReason?: string;
  delayMs?: number;
}

/**
 * MockPayoutGateway (03_IMPL §M6.7) — 실 PG/은행 전 Mock.
 * 성공/실패/지연을 idempotencyKey 별로 시드할 수 있다. 미시드면 기본 성공.
 * 실연동은 전자금융 규제 게이트 통과 전까지 금지(PAYOUT_GATEWAY=mock 강제, §M6.7 법무 게이트).
 */
@Injectable()
export class MockPayoutGateway implements PayoutGateway {
  private readonly logger = new Logger(MockPayoutGateway.name);
  private readonly seeded = new Map<string, SeededOutcome>();
  private seq = 0;

  /** 특정 멱등키의 결과를 시드(성공/실패/지연). */
  seed(idempotencyKey: string, outcome: SeededOutcome): void {
    this.seeded.set(idempotencyKey, outcome);
  }

  /** 시드 초기화. */
  reset(): void {
    this.seeded.clear();
  }

  async send(req: PayoutSendRequest): Promise<PayoutSendResult> {
    const outcome = this.seeded.get(req.idempotencyKey);

    if (outcome?.delayMs && outcome.delayMs > 0) {
      await new Promise((r) => setTimeout(r, outcome.delayMs));
    }

    if (outcome && !outcome.ok) {
      this.logger.warn(
        `mock payout FAIL key=${req.idempotencyKey} retryable=${outcome.retryable ?? false}`,
      );
      return {
        ok: false,
        retryable: outcome.retryable ?? false,
        failReason: outcome.failReason ?? 'mock_failure',
      };
    }

    const gatewayRef = `mock-${Date.now()}-${++this.seq}`;
    this.logger.log(`mock payout OK key=${req.idempotencyKey} ref=${gatewayRef} net=${req.net}`);
    return { ok: true, gatewayRef };
  }
}
