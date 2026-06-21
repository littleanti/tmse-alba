import { AuditService } from './audit.service';
import { AuditEventType } from './audit-event-type.enum';

function build() {
  const create = jest.fn(async () => ({}));
  const prisma = { auditEvent: { create } };
  const svc = new AuditService(prisma as never);
  return { svc, create };
}

describe('AuditService.recordEvent (03_IMPL §M9.6)', () => {
  it('구조화 입력 → actorType/ruleVersion/payloadHash 로 create', async () => {
    const { svc, create } = build();
    await svc.recordEvent({
      actorType: 'external_api',
      actorId: 'pg-mock',
      eventType: AuditEventType.PAYOUT_FAILED,
      entityType: 'payout',
      entityId: 'PAY-1',
      payload: { idempotencyKey: 'APP:PROOF', failReason: 'pg_timeout', phone: '01012345678' },
      correlationId: 'trace-abc',
      ruleVersion: 'wage-2026.1',
    });
    expect(create).toHaveBeenCalledTimes(1);
    const data = create.mock.calls[0][0].data as Record<string, unknown>;
    expect(data.actorType).toBe('external_api');
    expect(data.eventType).toBe('PAYOUT_FAILED');
    expect(data.entity).toBe('payout');
    expect(data.ruleVersion).toBe('wage-2026.1');
    expect(data.correlationId).toBe('trace-abc');
    expect(String(data.payloadHash)).toMatch(/^[0-9a-f]{64}$/);
    // 평문 전화번호 비저장
    expect(JSON.stringify(data.payload)).not.toContain('1012345678');
  });

  it('레거시 record() 는 actorId 유무로 actorType 추론', async () => {
    const { svc, create } = build();
    await svc.record('payout.requested', 'Payout', 'PAY-2', { idempotencyKey: 'k' }, null);
    await svc.record('auth.verify.success', 'user', 'u_1', { isNewUser: true }, 'u_1');
    const d0 = create.mock.calls[0][0].data as Record<string, unknown>;
    const d1 = create.mock.calls[1][0].data as Record<string, unknown>;
    expect(d0.actorType).toBe('system'); // actor 없음
    expect(d1.actorType).toBe('user'); // actor 있음
  });

  it('DB create 실패는 흡수(예외 전파 없음) — 누락 0 목표에서 부트/요청 보호', async () => {
    const prisma = {
      auditEvent: {
        create: jest.fn(async () => {
          throw new Error('no db');
        }),
      },
    };
    const svc = new AuditService(prisma as never);
    await expect(
      svc.recordEvent({
        actorType: 'system',
        eventType: AuditEventType.AUTOMATION_FAILURE_CAPTURED,
        entityType: 'automation_failure',
        entityId: 'x',
        payload: { failureType: 'payout', causeKey: 'payout.pg_timeout' },
      }),
    ).resolves.toBeUndefined();
  });
});
