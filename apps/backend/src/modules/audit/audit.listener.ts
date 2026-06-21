import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InProcessEventBus } from '../../common/events/in-process-event-bus';
import { AuditService, type AuditActorType } from './audit.service';
import { AUDIT_EVENT_CATALOG, AuditEventType } from './audit-event-type.enum';

/**
 * 도메인 이벤트 → §M9.5 카탈로그 매핑 (비동기/큐/스케줄러 경로).
 * 동기 요청 경로(AuditInterceptor)가 닿지 못하는 큐 워커·스케줄러 사건을 여기서 기록해
 * "전 구간 누락 없음"(§M9.3)을 보장한다.
 */
const EVENT_MAP: Record<
  string,
  { eventType: AuditEventType; entityType: string; idField: string }
> = {
  'payout.failed': {
    eventType: AuditEventType.PAYOUT_FAILED,
    entityType: 'payout',
    idField: 'payoutId',
  },
  'payout.succeeded': {
    eventType: AuditEventType.PAYOUT_SUCCEEDED,
    entityType: 'payout',
    idField: 'payoutId',
  },
  'welfare.risk_alerted': {
    eventType: AuditEventType.WELFARE_RISK_ALERTED,
    entityType: 'risk_signal',
    idField: 'entityId',
  },
  'rule.changed': {
    eventType: AuditEventType.RULE_CHANGED,
    entityType: 'welfare_rule',
    idField: 'ruleKey',
  },
};

/**
 * AuditListener (03_IMPL §M9.7.2 비동기 경로). 부팅 시 InProcessEventBus 에 구독을 등록한다.
 * 한 핸들러 실패가 발행자/타 구독자를 깨지 않도록 버스가 예외를 흡수한다(in-process-event-bus).
 */
@Injectable()
export class AuditListener implements OnModuleInit {
  private readonly logger = new Logger(AuditListener.name);

  constructor(
    private readonly bus: InProcessEventBus,
    private readonly audit: AuditService,
  ) {}

  onModuleInit(): void {
    for (const event of Object.keys(EVENT_MAP)) {
      this.bus.subscribe(event, (payload) => this.onDomainEvent(event, payload));
    }
  }

  private async onDomainEvent(event: string, payload: Record<string, unknown>): Promise<void> {
    const map = EVENT_MAP[event];
    if (!map) return;
    const catalog = AUDIT_EVENT_CATALOG[map.eventType];
    const actorType: AuditActorType =
      (payload.actorType as AuditActorType | undefined) ?? catalog?.actorType ?? 'system';
    const entityId = String(payload[map.idField] ?? payload.entityId ?? '');
    await this.audit.recordEvent({
      actorType,
      actorId: (payload.actorId as string | undefined) ?? null,
      eventType: map.eventType,
      entityType: map.entityType,
      entityId,
      payload,
      correlationId: (payload.correlationId as string | undefined) ?? null,
      ruleVersion: (payload.ruleVersion as string | undefined) ?? null,
    });
  }
}
