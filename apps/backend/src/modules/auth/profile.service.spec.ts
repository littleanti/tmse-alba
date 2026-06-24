import { AuthStatus } from '@prisma/client';
import { ProfileService } from './profile.service';

const auditMock = { record: jest.fn(async () => undefined) };

function makePrisma(initialAuthStatus: AuthStatus = AuthStatus.pending) {
  const user = {
    id: 'u_1',
    role: 'senior',
    name: '김순자',
    authStatus: initialAuthStatus,
  };
  const profiles = new Map<string, Record<string, unknown>>();
  return {
    _user: user,
    user: {
      findUnique: jest.fn(async () => ({ ...user })),
      update: jest.fn(async ({ data }: { data: { authStatus: AuthStatus } }) => {
        user.authStatus = data.authStatus;
        return { ...user };
      }),
    },
    seniorProfile: {
      upsert: jest.fn(
        async ({ where, create, update }: { where: { userId: string }; create: Record<string, unknown>; update: Record<string, unknown> }) => {
          const existing = profiles.get(where.userId);
          const merged = existing ? { ...existing, ...update } : { ...create };
          profiles.set(where.userId, merged);
          return merged;
        },
      ),
    },
    employerProfile: {
      upsert: jest.fn(
        async ({ where, create, update }: { where: { userId: string }; create: Record<string, unknown>; update: Record<string, unknown> }) => {
          const existing = profiles.get(where.userId);
          const merged = existing ? { ...existing, ...update } : { ...create };
          profiles.set(where.userId, merged);
          return merged;
        },
      ),
    },
  };
}

function makeEmployerPrisma(initialAuthStatus: AuthStatus = AuthStatus.pending) {
  const prisma = makePrisma(initialAuthStatus);
  prisma._user.role = 'employer';
  prisma._user.name = '청송농원';
  return prisma;
}

describe('ProfileService', () => {
  beforeEach(() => auditMock.record.mockClear());

  it('(e) 첫 senior-profile 저장 시 pending → verified(active) 전이', async () => {
    const prisma = makePrisma(AuthStatus.pending);
    const svc = new ProfileService(prisma as never, auditMock as never);
    const res = await svc.upsertSeniorProfile('u_1', {
      fontScale: 1.6,
      ttsEnabled: true,
      mobilityPreference: 'pickup_required',
      avoidWorkTypes: ['heavy_lift'],
    });
    expect(res.updated).toBe(true);
    expect(res.authStatus).toBe(AuthStatus.verified);
    expect(prisma.user.update).toHaveBeenCalled();
    expect(auditMock.record).toHaveBeenCalledWith(
      'me.senior_profile.updated',
      'user',
      'u_1',
      expect.objectContaining({ fields: expect.any(Array) }),
      'u_1',
    );
  });

  it('이미 verified 면 상태 전이/추가 update 없음', async () => {
    const prisma = makePrisma(AuthStatus.verified);
    const svc = new ProfileService(prisma as never, auditMock as never);
    const res = await svc.upsertSeniorProfile('u_1', { fontScale: 1.2 });
    expect(res.authStatus).toBe(AuthStatus.verified);
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it('(e) 첫 employer-profile 저장 시 프로필 생성 + pending → verified 전이', async () => {
    const prisma = makeEmployerPrisma(AuthStatus.pending);
    const svc = new ProfileService(prisma as never, auditMock as never);
    const res = await svc.upsertEmployerProfile('u_1', {
      businessName: '청송농원',
      businessRegNo: '123-45-67890',
      bizType: 'farm',
      defaultSiteLat: 36.1,
      defaultSiteLng: 127.4,
      payoutMethod: 'prepaid',
    });
    expect(res.updated).toBe(true);
    expect(res.authStatus).toBe(AuthStatus.verified);
    expect(prisma.employerProfile.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: 'u_1' },
        create: expect.objectContaining({ userId: 'u_1', businessName: '청송농원' }),
      }),
    );
    expect(prisma.user.update).toHaveBeenCalled();
    expect(auditMock.record).toHaveBeenCalledWith(
      'me.employer_profile.updated',
      'user',
      'u_1',
      expect.objectContaining({ fields: expect.any(Array) }),
      'u_1',
    );
  });

  it('employer-profile: 기존 프로필 부분 갱신 시 authStatus 유지(상태 전이 없음)', async () => {
    const prisma = makeEmployerPrisma(AuthStatus.verified);
    const svc = new ProfileService(prisma as never, auditMock as never);
    const res = await svc.upsertEmployerProfile('u_1', {
      businessName: '청송농원',
      bizType: 'restaurant',
    });
    expect(res.authStatus).toBe(AuthStatus.verified);
    expect(prisma.user.update).not.toHaveBeenCalled();
    expect(prisma.employerProfile.upsert).toHaveBeenCalled();
  });

  it('employer-profile: businessName 만으로 생성 가능', async () => {
    const prisma = makeEmployerPrisma(AuthStatus.pending);
    const svc = new ProfileService(prisma as never, auditMock as never);
    const res = await svc.upsertEmployerProfile('u_1', { businessName: '청송농원' });
    expect(res.updated).toBe(true);
    expect(res.authStatus).toBe(AuthStatus.verified);
    expect(prisma.employerProfile.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: { userId: 'u_1', businessName: '청송농원' },
        update: { businessName: '청송농원' },
      }),
    );
  });

  it('getMe: senior 는 계좌 등록 여부만 노출(토큰/원문 비노출)', async () => {
    const prisma = {
      user: {
        findUnique: jest.fn(async () => ({
          id: 'u_1',
          role: 'senior',
          name: '김순자',
          authStatus: AuthStatus.verified,
          seniorProfile: {
            homeLat: 36.1,
            homeLng: 127.4,
            preferredTimeWindows: [],
            avoidWorkTypes: ['heavy_lift'],
            mobilityPreference: 'pickup_required',
            accessibilityNeeds: { highContrast: true },
            fontScale: 1.6,
            ttsEnabled: true,
            payoutAccountRef: 'pa_tok_secret',
          },
          employerProfile: null,
          agency: null,
        })),
      },
    };
    const svc = new ProfileService(prisma as never, auditMock as never);
    const me = await svc.getMe('u_1') as { seniorProfile: Record<string, unknown> };
    expect(me.seniorProfile.payoutAccountRegistered).toBe(true);
    expect(JSON.stringify(me)).not.toContain('pa_tok_secret');
  });
});
