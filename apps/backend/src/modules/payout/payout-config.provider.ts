import { ConfigService } from '@nestjs/config';
import type { PayoutQueueConfig } from './payout.service';

/**
 * 지급 큐 설정 (03_IMPL §M6.8) — 최대 시도/백오프. 코드 상수 금지(환경 주입).
 * BullMQ attempts/backoff 의미를 인메모리 어댑터가 모사한다.
 */
export const PAYOUT_QUEUE_CONFIG = 'PAYOUT_QUEUE_CONFIG';

export function buildPayoutQueueConfig(config: ConfigService): PayoutQueueConfig {
  const attempts = Number(config.get<string>('PAYOUT_MAX_ATTEMPTS') ?? '5');
  const backoffMs = Number(config.get<string>('PAYOUT_BACKOFF_MS') ?? '2000');
  return {
    attempts: Number.isFinite(attempts) && attempts > 0 ? attempts : 5,
    backoffMs: Number.isFinite(backoffMs) && backoffMs >= 0 ? backoffMs : 2000,
  };
}

/**
 * 지급 게이트웨이 모드 게이트 (03_IMPL §M6.7 법무 게이트).
 * PAYOUT_GATEWAY=mock 강제. 실어댑터는 전자금융 규제 게이트 통과 전까지 주입 금지.
 * 'real' 을 명시해도 본 빌드에는 실어댑터가 없으므로 mock 으로 강제하고 경고한다.
 */
export function resolveGatewayMode(config: ConfigService): 'mock' {
  const mode = config.get<string>('PAYOUT_GATEWAY') ?? 'mock';
  if (mode !== 'mock') {
    // 실연동 차단: 본 마일스톤은 Mock 만 허용.
    // eslint-disable-next-line no-console
    console.warn(`PAYOUT_GATEWAY=${mode} 무시 — 전자금융 규제 게이트 전까지 mock 으로 강제합니다.`);
  }
  return 'mock';
}
