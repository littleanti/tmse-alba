import { ExecutionContext, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { MeController } from './me.controller';
import type { AuthUser } from '../../common/decorators/current-user.decorator';

/**
 * RBAC 통합(가드 체인) 테스트 — DB/HTTP 없이 글로벌 가드 2종을 실제 메타데이터로 구동한다.
 * 명세 §M1.9 T2~T6 / 권한 분리 요구(a).
 *
 * MeController 의 핸들러에 붙은 @Roles 메타데이터를 Reflector 로 실제 읽어 검사한다.
 */
const reflector = new Reflector();
const jwt = new JwtService({ secret: 'rbac-secret' });
const jwtGuard = new JwtAuthGuard(reflector, jwt);
const rolesGuard = new RolesGuard(reflector);

/** MeController 의 특정 메서드를 핸들러로 지목하는 ExecutionContext 생성. */
function ctxFor(
  method: keyof MeController,
  opts: { authHeader?: string; user?: AuthUser },
): ExecutionContext {
  const req: { headers: Record<string, string | undefined>; user?: AuthUser } = {
    headers: { authorization: opts.authHeader },
    user: opts.user,
  };
  return {
    switchToHttp: () => ({ getRequest: () => req }),
    getHandler: () => MeController.prototype[method],
    getClass: () => MeController,
  } as unknown as ExecutionContext;
}

function bearerFor(user: AuthUser, opts: { expired?: boolean; badSig?: boolean } = {}): string {
  const signer = opts.badSig ? new JwtService({ secret: 'WRONG' }) : jwt;
  const token = signer.sign(
    { sub: user.id, role: user.role, authStatus: 'verified' },
    { expiresIn: opts.expired ? '-1s' : '15m' },
  );
  return `Bearer ${token}`;
}

describe('RBAC 가드 체인 (MeController)', () => {
  it('(a)(T4) 토큰 없이 GET /me → 401', async () => {
    const ctx = ctxFor('getMe', {});
    await expect(jwtGuard.canActivate(ctx)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('(T5) 만료 토큰 → 401', async () => {
    const ctx = ctxFor('getMe', {
      authHeader: bearerFor({ id: 'u1', role: 'senior' }, { expired: true }),
    });
    await expect(jwtGuard.canActivate(ctx)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('(T6) 서명 불일치 토큰 → 401', async () => {
    const ctx = ctxFor('getMe', {
      authHeader: bearerFor({ id: 'u1', role: 'senior' }, { badSig: true }),
    });
    await expect(jwtGuard.canActivate(ctx)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('유효 토큰: JwtAuthGuard 가 req.user 주입 후 RolesGuard 통과(senior GET /me)', async () => {
    const ctx = ctxFor('getMe', { authHeader: bearerFor({ id: 'u1', role: 'senior' }) });
    await expect(jwtGuard.canActivate(ctx)).resolves.toBe(true);
    expect(rolesGuard.canActivate(ctx)).toBe(true);
  });

  it('(T1) senior 토큰으로 PUT /me/senior-profile → 통과', async () => {
    const ctx = ctxFor('updateSeniorProfile', {
      authHeader: bearerFor({ id: 'u1', role: 'senior' }),
    });
    await expect(jwtGuard.canActivate(ctx)).resolves.toBe(true);
    expect(rolesGuard.canActivate(ctx)).toBe(true);
  });

  it('(a)(T2) employer 토큰으로 PUT /me/senior-profile → 403', async () => {
    const ctx = ctxFor('updateSeniorProfile', {
      authHeader: bearerFor({ id: 'u2', role: 'employer' }),
    });
    await expect(jwtGuard.canActivate(ctx)).resolves.toBe(true);
    expect(() => rolesGuard.canActivate(ctx)).toThrow(ForbiddenException);
  });

  it('(a)(T3) agency_admin 토큰으로 PUT /me/payout-account → 403', async () => {
    const ctx = ctxFor('updatePayoutAccount', {
      authHeader: bearerFor({ id: 'u3', role: 'agency_admin' }),
    });
    await expect(jwtGuard.canActivate(ctx)).resolves.toBe(true);
    expect(() => rolesGuard.canActivate(ctx)).toThrow(ForbiddenException);
  });
});
