import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import type { AuthUser } from '../decorators/current-user.decorator';
import type { AppRole } from '../decorators/roles.decorator';

interface JwtPayload {
  sub: string;
  role: AppRole;
  agencyId?: string | null;
}

interface RequestWithUser extends Request {
  user?: AuthUser;
}

/**
 * 글로벌 1순위 가드: JWT 검증.
 * @Public() 라우트는 면제한다(예: /v3/health).
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      ctx.getHandler(),
      ctx.getClass(),
    ]);
    if (isPublic) return true;

    const req = ctx.switchToHttp().getRequest<RequestWithUser>();
    const header = req.headers.authorization;
    const token = header?.replace(/^Bearer\s+/i, '');
    if (!token) throw new UnauthorizedException('missing token');

    try {
      const payload = await this.jwt.verifyAsync<JwtPayload>(token);
      req.user = { id: payload.sub, role: payload.role, agencyId: payload.agencyId ?? null };
      return true;
    } catch {
      throw new UnauthorizedException('invalid token');
    }
  }
}
