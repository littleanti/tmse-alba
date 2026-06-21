/**
 * EventBusPort (03_IMPL §M4.5) — 도메인 이벤트 발행 추상화. 본 마일스톤은 로그 Mock.
 * application.confirmed → 알림·통근계획(M5) 트리거, job.filled → 구인자 확정 알림.
 * M5/M7 에서 실제 메시지 버스 어댑터로 교체한다(발행 지점은 본 마일스톤이 고정).
 */
import type { MatchEvent } from '../enums/match.enums';

export const EVENT_BUS_PORT = Symbol('EVENT_BUS_PORT');

export interface EventBusPort {
  publish(event: MatchEvent, payload: Record<string, unknown>): Promise<void>;
}
