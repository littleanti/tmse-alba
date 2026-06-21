import { PayoutAccountService } from './payout-account.service';
import { MockPayoutTokenizer } from './adapters/mock-payout-tokenizer';

const auditMock = { record: jest.fn(async () => undefined) };

function makePrisma(profileExists: boolean) {
  const stored: { userId: string; payoutAccountRef?: string } | null = profileExists
    ? { userId: 'u_1' }
    : null;
  const state = { profile: stored };
  return {
    _state: state,
    user: { findUnique: jest.fn(async () => ({ id: 'u_1' })) },
    seniorProfile: {
      findUnique: jest.fn(async () => state.profile),
      create: jest.fn(async ({ data }: { data: { userId: string; payoutAccountRef: string } }) => {
        state.profile = { userId: data.userId, payoutAccountRef: data.payoutAccountRef };
        return state.profile;
      }),
      update: jest.fn(async ({ data }: { data: { payoutAccountRef: string } }) => {
        state.profile = { userId: 'u_1', payoutAccountRef: data.payoutAccountRef };
        return state.profile;
      }),
    },
  };
}

describe('PayoutAccountService', () => {
  beforeEach(() => auditMock.record.mockClear());

  it('(f) 토큰 참조만 저장 — 원문(accountNo/holderName) 비저장', async () => {
    const prisma = makePrisma(true);
    const svc = new PayoutAccountService(
      prisma as never,
      auditMock as never,
      new MockPayoutTokenizer(),
    );
    const res = await svc.register('u_1', {
      bankCode: '004',
      accountNo: '1002123456789',
      holderName: '김순자',
    });
    expect(res.registered).toBe(true);
    expect(res.tokenRef).toMatch(/^pa_tok_/);
    expect(res.accountRefMasked).toBe('****6789');

    // 저장된 프로필에 원문 흔적이 없어야 한다.
    const saved = JSON.stringify(prisma._state.profile);
    expect(saved).toContain('pa_tok_');
    expect(saved).not.toContain('1002123456789');
    expect(saved).not.toContain('김순자');

    // 감사 payload 에도 원문 없음(maskedTail 만)
    expect(auditMock.record).toHaveBeenCalledWith(
      'me.payout_account.registered',
      'user',
      'u_1',
      expect.objectContaining({ maskedTail: '6789' }),
      'u_1',
    );
    const auditArg = JSON.stringify(auditMock.record.mock.calls[0]);
    expect(auditArg).not.toContain('1002123456789');
    expect(auditArg).not.toContain('김순자');
  });

  it('프로필이 없으면 생성하며 ref 저장', async () => {
    const prisma = makePrisma(false);
    const svc = new PayoutAccountService(
      prisma as never,
      auditMock as never,
      new MockPayoutTokenizer(),
    );
    await svc.register('u_1', { bankCode: '088', accountNo: '110-222-333333', holderName: '홍길동' });
    expect(prisma.seniorProfile.create).toHaveBeenCalled();
    expect(prisma._state.profile?.payoutAccountRef).toMatch(/^pa_tok_/);
  });

  it('토큰화 실패 시 502(BadGateway)', async () => {
    const prisma = makePrisma(true);
    const failing = {
      tokenize: jest.fn(async () => {
        throw new Error('pg down');
      }),
    };
    const svc = new PayoutAccountService(prisma as never, auditMock as never, failing as never);
    await expect(
      svc.register('u_1', { bankCode: '004', accountNo: '1002123456789', holderName: '김순자' }),
    ).rejects.toMatchObject({ status: 502 });
  });
});
