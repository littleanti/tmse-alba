import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { JwtAuthGuard } from './jwt-auth.guard';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';

interface FakeReq {
  headers: Record<string, string | undefined>;
  user?: unknown;
}

function makeContext(req: FakeReq): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => req }),
    getHandler: () => ({}),
    getClass: () => ({}),
  } as unknown as ExecutionContext;
}

function makeReflector(isPublic: boolean): Reflector {
  return {
    getAllAndOverride: (key: string) => (key === IS_PUBLIC_KEY ? isPublic : undefined),
  } as unknown as Reflector;
}

describe('JwtAuthGuard', () => {
  it('@Public 라우트는 토큰 없이 통과한다 (/v3/health)', async () => {
    const jwt = { verifyAsync: jest.fn() } as unknown as JwtService;
    const guard = new JwtAuthGuard(makeReflector(true), jwt);
    const req: FakeReq = { headers: {} };

    await expect(guard.canActivate(makeContext(req))).resolves.toBe(true);
    expect(jwt.verifyAsync).not.toHaveBeenCalled();
  });

  it('보호 라우트에서 토큰이 없으면 401', async () => {
    const jwt = { verifyAsync: jest.fn() } as unknown as JwtService;
    const guard = new JwtAuthGuard(makeReflector(false), jwt);
    const req: FakeReq = { headers: {} };

    await expect(guard.canActivate(makeContext(req))).rejects.toThrow(UnauthorizedException);
  });

  it('유효한 토큰이면 req.user 를 채우고 통과한다(agencyId 없으면 null)', async () => {
    const jwt = {
      verifyAsync: jest.fn().mockResolvedValue({ sub: 'user-1', role: 'employer' }),
    } as unknown as JwtService;
    const guard = new JwtAuthGuard(makeReflector(false), jwt);
    const req: FakeReq = { headers: { authorization: 'Bearer good.token.here' } };

    await expect(guard.canActivate(makeContext(req))).resolves.toBe(true);
    expect(req.user).toEqual({ id: 'user-1', role: 'employer', agencyId: null });
  });

  it('토큰에 agencyId 가 있으면 req.user 에 전달한다(M8 기관 스코프)', async () => {
    const jwt = {
      verifyAsync: jest
        .fn()
        .mockResolvedValue({ sub: 'admin-1', role: 'agency_admin', agencyId: 'agency-12' }),
    } as unknown as JwtService;
    const guard = new JwtAuthGuard(makeReflector(false), jwt);
    const req: FakeReq = { headers: { authorization: 'Bearer good.token.here' } };

    await expect(guard.canActivate(makeContext(req))).resolves.toBe(true);
    expect(req.user).toEqual({ id: 'admin-1', role: 'agency_admin', agencyId: 'agency-12' });
  });

  it('만료/위조 토큰이면 401 invalid token', async () => {
    const jwt = {
      verifyAsync: jest.fn().mockRejectedValue(new Error('jwt expired')),
    } as unknown as JwtService;
    const guard = new JwtAuthGuard(makeReflector(false), jwt);
    const req: FakeReq = { headers: { authorization: 'Bearer bad.token' } };

    await expect(guard.canActivate(makeContext(req))).rejects.toThrow('invalid token');
  });
});
