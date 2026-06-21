import { JwtService } from '@nestjs/jwt';
import {
  BadRequestException,
  GoneException,
  NotFoundException,
} from '@nestjs/common';
import { AuthStatus, UserRole } from '@prisma/client';
import { AuthService, OtpLockedError } from './auth.service';
import { InMemoryOtpStore } from './adapters/in-memory-otp-store';
import { InMemoryRateLimiter, RateLimitExceededError } from './rate-limiter.port';
import { MockOtpSender } from './adapters/mock-otp-sender';
import { OTP_MAX_ATTEMPTS } from './otp-store.port';

/** OtpSender 스파이: 발송된 평문 코드를 가로채 검증 흐름을 단위 테스트한다. */
class CapturingOtpSender extends MockOtpSender {
  lastCode?: string;
  override async send(phone: string, code: string) {
    this.lastCode = code;
    return { channel: 'mock' as const };
  }
}

interface FakeUser {
  id: string;
  phone: string;
  role: UserRole;
  authStatus: AuthStatus;
  name: string | null;
}

function makePrismaMock() {
  const users: FakeUser[] = [];
  let seq = 0;
  return {
    _users: users,
    user: {
      findUnique: jest.fn(async ({ where }: { where: { phone?: string; id?: string } }) => {
        return (
          users.find(
            (u) => (where.phone && u.phone === where.phone) || (where.id && u.id === where.id),
          ) ?? null
        );
      }),
      create: jest.fn(async ({ data }: { data: Partial<FakeUser> }) => {
        const u: FakeUser = {
          id: `u_${++seq}`,
          phone: data.phone!,
          role: data.role ?? UserRole.senior,
          authStatus: data.authStatus ?? AuthStatus.pending,
          name: data.name ?? null,
        };
        users.push(u);
        return u;
      }),
      update: jest.fn(async ({ where, data }: { where: { id: string }; data: Partial<FakeUser> }) => {
        const u = users.find((x) => x.id === where.id)!;
        Object.assign(u, data);
        return u;
      }),
    },
  };
}

const auditMock = { record: jest.fn(async () => undefined) };

function makeService(prisma = makePrismaMock()) {
  const jwt = new JwtService({ secret: 'test-secret' });
  const sender = new CapturingOtpSender();
  const store = new InMemoryOtpStore();
  const rl = new InMemoryRateLimiter();
  const svc = new AuthService(
    prisma as never,
    jwt,
    auditMock as never,
    sender,
    store,
    rl,
  );
  return { svc, jwt, sender, store, rl, prisma };
}

describe('AuthService', () => {
  beforeEach(() => {
    auditMock.record.mockClear();
  });

  it('requestOtp: 형식 오류 번호는 400', async () => {
    const { svc } = makeService();
    await expect(svc.requestOtp('123')).rejects.toBeInstanceOf(BadRequestException);
  });

  it('requestOtp: requestId 반환 + 코드 발송(평문은 발송 채널로만)', async () => {
    const { svc, sender } = makeService();
    const res = await svc.requestOtp('010-1234-5678', 'senior');
    expect(res.requestId).toMatch(/^otp_/);
    expect(res.expiresInSec).toBe(180);
    expect(sender.lastCode).toMatch(/^\d{6}$/);
  });

  it('(d) verify 성공 시 JWT(access+refresh) 발급, 신규 가입은 pending', async () => {
    const { svc, sender, jwt } = makeService();
    const { requestId } = await svc.requestOtp('010-1111-2222', 'employer');
    const out = await svc.verifyOtp(requestId, sender.lastCode!);
    expect(out.isNewUser).toBe(true);
    expect(out.user.role).toBe('employer');
    expect(out.user.authStatus).toBe(AuthStatus.pending);
    expect(out.tokenType).toBe('Bearer');
    expect(out.expiresInSec).toBe(900);

    const claims = jwt.verify<{ sub: string; role: string; authStatus: string }>(out.accessToken);
    expect(claims.sub).toBe(out.user.id);
    expect(claims.role).toBe('employer');
    expect(claims.authStatus).toBe(AuthStatus.pending);

    const refresh = jwt.verify<{ sub: string; typ: string }>(out.refreshToken);
    expect(refresh.typ).toBe('refresh');
    expect(refresh.sub).toBe(out.user.id);
  });

  it('verify: 기존 사용자는 isNewUser=false 로 재로그인', async () => {
    const { svc, sender } = makeService();
    const r1 = await svc.requestOtp('010-3333-4444', 'senior');
    const first = await svc.verifyOtp(r1.requestId, sender.lastCode!);
    expect(first.isNewUser).toBe(true);

    const r2 = await svc.requestOtp('010-3333-4444');
    const second = await svc.verifyOtp(r2.requestId, sender.lastCode!);
    expect(second.isNewUser).toBe(false);
    expect(second.user.id).toBe(first.user.id);
  });

  it('verify: 없는 requestId 는 404', async () => {
    const { svc } = makeService();
    await expect(svc.verifyOtp('otp_nope', '000000')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('(T9) 성공한 requestId 재사용은 404 (1회용 소비)', async () => {
    const { svc, sender } = makeService();
    const { requestId } = await svc.requestOtp('010-5555-6666', 'senior');
    await svc.verifyOtp(requestId, sender.lastCode!);
    await expect(svc.verifyOtp(requestId, sender.lastCode!)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('(T8) 만료된 OTP 는 410', async () => {
    const { svc, sender, store } = makeService();
    const { requestId } = await svc.requestOtp('010-7777-8888', 'senior');
    // 레코드의 expiresAt 을 과거로 바꿔 만료 시뮬레이션
    const rec = await store.get(requestId);
    await store.set(requestId, { ...rec!, expiresAt: Date.now() - 1 }, 180);
    await expect(svc.verifyOtp(requestId, sender.lastCode!)).rejects.toBeInstanceOf(GoneException);
  });

  it('(b)(T7) 잘못된 코드 5회 → 400 누적, 6회째 423 잠금', async () => {
    const { svc } = makeService();
    const { requestId } = await svc.requestOtp('010-9999-0000', 'senior');
    for (let i = 0; i < OTP_MAX_ATTEMPTS - 1; i++) {
      await expect(svc.verifyOtp(requestId, '111111')).rejects.toBeInstanceOf(BadRequestException);
    }
    // 5번째 실패 시 attempts 가 5 에 도달 → 잠금
    await expect(svc.verifyOtp(requestId, '111111')).rejects.toBeInstanceOf(OtpLockedError);
    // 이후 올바른 코드라도 잠금
    await expect(svc.verifyOtp(requestId, '111111')).rejects.toBeInstanceOf(OtpLockedError);
  });

  it('(T10) 분당 레이트리밋 초과 시 RateLimitExceededError', async () => {
    const { svc } = makeService();
    const phone = '010-1212-3434';
    await svc.requestOtp(phone);
    await svc.requestOtp(phone);
    await svc.requestOtp(phone);
    await expect(svc.requestOtp(phone)).rejects.toBeInstanceOf(RateLimitExceededError);
  });

  it('verify 성공은 AuditEvent(auth.verify.success) 를 기록한다', async () => {
    const { svc, sender } = makeService();
    const { requestId } = await svc.requestOtp('010-4321-8765', 'senior');
    await svc.verifyOtp(requestId, sender.lastCode!);
    expect(auditMock.record).toHaveBeenCalledWith(
      'auth.verify.success',
      'user',
      expect.any(String),
      expect.objectContaining({ isNewUser: true }),
      expect.any(String),
    );
  });

  it('refresh: refresh 토큰으로 새 access/refresh 회전', async () => {
    const { svc, sender } = makeService();
    const { requestId } = await svc.requestOtp('010-2468-1357', 'senior');
    const verified = await svc.verifyOtp(requestId, sender.lastCode!);
    const rotated = await svc.refresh(verified.refreshToken);
    expect(rotated.accessToken).toBeTruthy();
    expect(rotated.refreshToken).toBeTruthy();
    expect(rotated.tokenType).toBe('Bearer');
  });

  it('refresh: access 토큰을 refresh 로 쓰면 거부', async () => {
    const { svc, sender } = makeService();
    const { requestId } = await svc.requestOtp('010-1010-2020', 'senior');
    const verified = await svc.verifyOtp(requestId, sender.lastCode!);
    await expect(svc.refresh(verified.accessToken)).rejects.toThrow();
  });
});
