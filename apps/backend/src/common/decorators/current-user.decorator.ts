import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import type { AppRole } from './roles.decorator';

export interface AuthUser {
  id: string;
  role: AppRole;
}

interface RequestWithUser extends Request {
  user?: AuthUser;
}

/** 인증된 사용자(req.user)를 핸들러 파라미터로 주입한다. */
export const CurrentUser = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): AuthUser | undefined =>
    ctx.switchToHttp().getRequest<RequestWithUser>().user,
);
