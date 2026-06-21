import { Reflector } from '@nestjs/core';
import { lastValueFrom, of } from 'rxjs';
import { AuditInterceptor } from './audit.interceptor';
import { type AuditMeta } from './audit.decorator';
import { AuditEventType } from './audit-event-type.enum';
import type { ExecutionContext, CallHandler } from '@nestjs/common';

function ctxWith(meta: AuditMeta | undefined, user?: { id: string; role: string }): ExecutionContext {
  const handler = () => undefined;
  const reflectorGet = jest.fn().mockReturnValue(meta);
  return {
    getType: () => 'http',
    getHandler: () => handler,
    switchToHttp: () => ({ getRequest: () => ({ user }) }),
    _reflectorGet: reflectorGet,
  } as unknown as ExecutionContext;
}

describe('AuditInterceptor (03_IMPL §M9.7.2 동기 경로)', () => {
  it('@Audit 메타 + 성공 응답 → recordEvent 자동 기록', async () => {
    const audit = { recordEvent: jest.fn(async () => {}) };
    const reflector = new Reflector();
    jest.spyOn(reflector, 'get').mockReturnValue({
      eventType: AuditEventType.APPLICATION_CREATED,
      entityType: 'application',
      resolveId: (res: unknown) => (res as { id: string }).id,
    } satisfies AuditMeta);

    const interceptor = new AuditInterceptor(reflector, audit as never);
    const ctx = ctxWith(undefined, { id: 'u1', role: 'senior' });
    const next: CallHandler = { handle: () => of({ id: 'APP-1', jobId: 'J-1' }) };

    await lastValueFrom(interceptor.intercept(ctx, next));
    // tap 의 fire-and-forget 기록을 기다린다.
    await new Promise((r) => setImmediate(r));

    expect(audit.recordEvent).toHaveBeenCalledTimes(1);
    const arg = audit.recordEvent.mock.calls[0][0] as { eventType: string; entityId: string; actorType: string };
    expect(arg.eventType).toBe(AuditEventType.APPLICATION_CREATED);
    expect(arg.entityId).toBe('APP-1');
    expect(arg.actorType).toBe('user'); // req.user 존재 → user
  });

  it('@Audit 메타 없으면 기록하지 않는다', async () => {
    const audit = { recordEvent: jest.fn(async () => {}) };
    const reflector = new Reflector();
    jest.spyOn(reflector, 'get').mockReturnValue(undefined);
    const interceptor = new AuditInterceptor(reflector, audit as never);
    const next: CallHandler = { handle: () => of({ id: 'x' }) };
    await lastValueFrom(interceptor.intercept(ctxWith(undefined), next));
    await new Promise((r) => setImmediate(r));
    expect(audit.recordEvent).not.toHaveBeenCalled();
  });
});
