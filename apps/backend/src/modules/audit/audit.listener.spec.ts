import { AuditListener } from './audit.listener';
import { InProcessEventBus } from '../../common/events/in-process-event-bus';
import { AuditEventType } from './audit-event-type.enum';

describe('AuditListener (03_IMPL §M9.7.2 비동기 경로)', () => {
  it('payout.failed 도메인 이벤트 → PAYOUT_FAILED 감사 기록(큐 워커 경로 누락 0)', async () => {
    const bus = new InProcessEventBus();
    const audit = { recordEvent: jest.fn(async () => {}) };
    const listener = new AuditListener(bus, audit as never);
    listener.onModuleInit();

    await bus.publish('payout.failed', {
      payoutId: 'PAY-1',
      idempotencyKey: 'APP:PROOF',
      failReason: 'pg_timeout',
    });

    expect(audit.recordEvent).toHaveBeenCalledTimes(1);
    const arg = audit.recordEvent.mock.calls[0][0] as { eventType: string; entityId: string; actorType: string };
    expect(arg.eventType).toBe(AuditEventType.PAYOUT_FAILED);
    expect(arg.entityId).toBe('PAY-1');
    expect(arg.actorType).toBe('external_api'); // 카탈로그 기본 actor_type
  });

  it('payout.succeeded → PAYOUT_SUCCEEDED', async () => {
    const bus = new InProcessEventBus();
    const audit = { recordEvent: jest.fn(async () => {}) };
    new AuditListener(bus, audit as never).onModuleInit();
    await bus.publish('payout.succeeded', { payoutId: 'PAY-2', idempotencyKey: 'k' });
    expect(audit.recordEvent.mock.calls[0][0].eventType).toBe(AuditEventType.PAYOUT_SUCCEEDED);
  });

  it('구독되지 않은 이벤트는 무시', async () => {
    const bus = new InProcessEventBus();
    const audit = { recordEvent: jest.fn(async () => {}) };
    new AuditListener(bus, audit as never).onModuleInit();
    await bus.publish('some.other.event', { x: 1 });
    expect(audit.recordEvent).not.toHaveBeenCalled();
  });
});
