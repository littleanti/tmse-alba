import { AuditService, hashPayload, maskPII } from './audit.service';

describe('audit maskPII', () => {
  it('알려진 PII 키(phone/accountNo/holderName/name)를 마스킹한다', () => {
    const masked = maskPII({
      phone: '+821012345678',
      accountNo: '1002123456789',
      holderName: '김순자',
      name: '홍길동',
      isNewUser: true,
    }) as Record<string, unknown>;
    expect(String(masked.phone)).not.toContain('1012345678');
    expect(String(masked.accountNo)).not.toContain('1002123456789');
    expect(String(masked.holderName)).not.toContain('김순자');
    // 비-PII 메타는 보존
    expect(masked.isNewUser).toBe(true);
  });

  it('중첩 객체/배열도 재귀 마스킹한다', () => {
    const masked = maskPII({
      nested: { phone: '01012345678', safe: 'keep' },
      list: [{ name: '김' }],
    }) as { nested: Record<string, unknown>; list: Array<Record<string, unknown>> };
    expect(String(masked.nested.phone)).not.toContain('1012345678');
    expect(masked.nested.safe).toBe('keep');
  });

  it('짧은 값(<=4)은 *** 로 완전 마스킹', () => {
    const masked = maskPII({ name: 'ab' }) as Record<string, unknown>;
    expect(masked.name).toBe('***');
  });
});

describe('hashPayload', () => {
  it('SHA-256 64자 hex, 키 순서 무관', () => {
    const a = hashPayload({ x: 1, y: 2 });
    const b = hashPayload({ y: 2, x: 1 });
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(a).toBe(b);
  });
});

describe('AuditService.record', () => {
  it('마스킹된 payload + payloadHash 로 auditEvent.create 호출', async () => {
    const create = jest.fn(async () => ({}));
    const prisma = { auditEvent: { create } };
    const svc = new AuditService(prisma as never);
    await svc.record('auth.verify.success', 'user', 'u_1', { phone: '01012345678', isNewUser: true }, 'u_1');

    expect(create).toHaveBeenCalledTimes(1);
    const arg = create.mock.calls[0][0] as { data: Record<string, unknown> };
    expect(arg.data.eventType).toBe('auth.verify.success');
    expect(arg.data.payloadHash).toMatch(/^[0-9a-f]{64}$/);
    // 저장 payload 에 평문 전화번호 없음
    expect(JSON.stringify(arg.data.payload)).not.toContain('1012345678');
  });

  it('DB create 실패는 흡수한다(예외 전파 없음)', async () => {
    const prisma = {
      auditEvent: {
        create: jest.fn(async () => {
          throw new Error('no db');
        }),
      },
    };
    const svc = new AuditService(prisma as never);
    await expect(svc.record('x', 'user', 'u_1')).resolves.toBeUndefined();
  });
});
