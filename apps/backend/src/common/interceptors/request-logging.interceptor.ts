import {
  CallHandler,
  ExecutionContext,
  Injectable,
  Logger,
  NestInterceptor,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import { randomUUID } from 'crypto';

interface RequestWithId extends Request {
  requestId?: string;
}

/**
 * 모든 요청에 requestId 를 부여하고 구조화(JSON) 로그를 남긴다.
 * 운영에서는 nestjs-pino + redact + OTel trace_id 주입으로 교체 권장(M9).
 */
@Injectable()
export class RequestLoggingInterceptor implements NestInterceptor {
  private readonly logger = new Logger('HTTP');

  intercept(ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = ctx.switchToHttp().getRequest<RequestWithId>();
    const incoming = req.headers['x-request-id'];
    const reqId = (Array.isArray(incoming) ? incoming[0] : incoming) ?? randomUUID();
    req.requestId = reqId;

    const res = ctx.switchToHttp().getResponse<Response>();
    res.setHeader('x-request-id', reqId);

    const start = Date.now();
    const { method, originalUrl, url } = req;
    const path = originalUrl ?? url;

    return next.handle().pipe(
      tap({
        next: () => this.log(reqId, method, path, res.statusCode, start),
        error: () => this.log(reqId, method, path, res.statusCode, start),
      }),
    );
  }

  private log(
    requestId: string,
    method: string,
    url: string,
    statusCode: number,
    start: number,
  ): void {
    this.logger.log(
      JSON.stringify({
        requestId,
        method,
        url,
        statusCode,
        durationMs: Date.now() - start,
      }),
    );
  }
}
