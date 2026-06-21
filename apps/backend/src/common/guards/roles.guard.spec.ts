import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RolesGuard } from './roles.guard';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import { ROLES_KEY, type AppRole } from '../decorators/roles.decorator';
import type { AuthUser } from '../decorators/current-user.decorator';

function makeContext(user?: AuthUser): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => ({ user }) }),
    getHandler: () => ({}),
    getClass: () => ({}),
  } as unknown as ExecutionContext;
}

/**
 * Reflector 모킹 헬퍼.
 * isPublic / required(roles) 두 메타데이터를 키별로 반환한다.
 */
function makeReflector(opts: { isPublic?: boolean; required?: AppRole[] | undefined }): Reflector {
  return {
    getAllAndOverride: (key: string) => {
      if (key === IS_PUBLIC_KEY) return opts.isPublic ?? false;
      if (key === ROLES_KEY) return opts.required;
      return undefined;
    },
  } as unknown as Reflector;
}

describe('RolesGuard', () => {
  it('@Public 라우트는 역할 검사 없이 통과한다', () => {
    const guard = new RolesGuard(makeReflector({ isPublic: true }));
    expect(guard.canActivate(makeContext())).toBe(true);
  });

  it('@Roles 미지정(역할 제한 없음) 라우트는 통과한다', () => {
    const guard = new RolesGuard(makeReflector({ required: undefined }));
    expect(guard.canActivate(makeContext({ id: 'u1', role: 'senior' }))).toBe(true);
  });

  it('빈 역할 배열도 제한 없음으로 통과한다', () => {
    const guard = new RolesGuard(makeReflector({ required: [] }));
    expect(guard.canActivate(makeContext({ id: 'u1', role: 'senior' }))).toBe(true);
  });

  it('허용된 역할이면 통과한다', () => {
    const guard = new RolesGuard(makeReflector({ required: ['agency_admin'] }));
    expect(guard.canActivate(makeContext({ id: 'u1', role: 'agency_admin' }))).toBe(true);
  });

  it('역할이 불일치하면 ForbiddenException 을 던진다', () => {
    const guard = new RolesGuard(makeReflector({ required: ['agency_admin'] }));
    expect(() => guard.canActivate(makeContext({ id: 'u1', role: 'senior' }))).toThrow(
      ForbiddenException,
    );
  });

  it('user 가 없으면(인증 안 됨) ForbiddenException 을 던진다', () => {
    const guard = new RolesGuard(makeReflector({ required: ['employer'] }));
    expect(() => guard.canActivate(makeContext(undefined))).toThrow(ForbiddenException);
  });
});
