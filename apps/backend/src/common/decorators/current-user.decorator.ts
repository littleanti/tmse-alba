import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import type { AppRole } from './roles.decorator';

export interface AuthUser {
  id: string;
  role: AppRole;
  /** agency_admin 소속 기관(기관 스코프 가드, M8). 그 외 역할은 보통 null. */
  agencyId?: string | null;
}

interface RequestWithUser extends Request {
  user?: AuthUser;
}

/** 인증된 사용자(req.user)를 핸들러 파라미터로 주입한다. */
export const CurrentUser = createParamDecorator(
  (_: unknown, ctx: ExecutionContext): AuthUser | undefined =>
    ctx.switchToHttp().getRequest<RequestWithUser>().user,
);
