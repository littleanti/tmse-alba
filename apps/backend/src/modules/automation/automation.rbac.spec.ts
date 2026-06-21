import { Reflector } from '@nestjs/core';
import { ForbiddenException } from '@nestjs/common';
import { RolesGuard } from '../../common/guards/roles.guard';
import { AutomationController } from './automation.controller';
import { AuditController } from '../audit/audit.controller';
import { ObservabilityController } from '../observability/observability.controller';
import type { ExecutionContext } from '@nestjs/common';

/** 컨트롤러 클래스의 @Roles 메타가 RolesGuard 로 강제되는지 검증(T-13). */
function ctxForClass(controller: object, user?: { role: string }): ExecutionContext {
  return {
    getHandler: () => function handler() {},
    getClass: () => controller.constructor as never,
    switchToHttp: () => ({ getRequest: () => ({ user }) }),
  } as unknown as ExecutionContext;
}

describe('M9 RBAC (03_IMPL §M9 / T-13)', () => {
  const guard = new RolesGuard(new Reflector());

  const controllers = [
    ['AutomationController', AutomationController],
    ['AuditController', AuditController],
    ['ObservabilityController', ObservabilityController],
  ] as const;

  for (const [name, Ctrl] of controllers) {
    it(`${name}: senior/employer 는 403`, () => {
      const inst = Object.create(Ctrl.prototype);
      for (const role of ['senior', 'employer']) {
        expect(() => guard.canActivate(ctxForClass(inst, { role }))).toThrow(ForbiddenException);
      }
    });

    it(`${name}: agency_admin 은 허용`, () => {
      const inst = Object.create(Ctrl.prototype);
      expect(guard.canActivate(ctxForClass(inst, { role: 'agency_admin' }))).toBe(true);
    });
  }
});
