import {
  CallHandler,
  ExecutionContext,
  Injectable,
  Logger,
  NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import { trace } from '@opentelemetry/api';
import { AuditService, type AuditActorType } from './audit.service';
import { AUDIT_META, type AuditMeta } from './audit.decorator';
import { AUDIT_EVENT_CATALOG } from './audit-event-type.enum';
import type { AuthUser } from '../../common/decorators/current-user.decorator';

/**
 * AuditInterceptor (03_IMPL §M9.7.2) — 동기 요청 경로 일괄 감사 기록.
 *
 * @Audit 메타가 붙은 핸들러의 응답이 성공하면, §M9.5 카탈로그 사건으로 자동 기록한다.
 * 비동기/큐/스케줄러 경로는 audit.listener(도메인 이벤트 구독)가 담당해 "전 구간 누락 없음"을 보장한다.
 *
 * correlationId 는 활성 OTel trace_id 를 사용해 AuditEvent ↔ 트레이스를 연결한다(§M9.8).
 */
@Injectable()
export class AuditInterceptor implements NestInterceptor {
  private readonly logger = new Logger(AuditInterceptor.name);

  constructor(
    private readonly reflector: Reflector,
    private readonly audit: AuditService,
  ) {}

  intercept(ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    const meta = this.reflector.get<AuditMeta | undefined>(AUDIT_META, ctx.getHandler());
    if (!meta || ctx.getType() !== 'http') {
      return next.handle();
    }

    const req = ctx.switchToHttp().getRequest<Request & { user?: AuthUser }>();
    const user = req.user;
    const catalog = AUDIT_EVENT_CATALOG[meta.eventType];
    const actorType: AuditActorType = user ? 'user' : catalog?.actorType ?? 'system';

    return next.handle().pipe(
      tap((res) => {
        // 응답 성공 후 기록. 기록 실패가 요청 응답을 깨지 않도록 비동기 fire-and-forget + 흡수.
        void this.safeRecord(meta, actorType, user, res);
      }),
    );
  }

  private async safeRecord(
    meta: AuditMeta,
    actorType: AuditActorType,
    user: AuthUser | undefined,
    res: unknown,
  ): Promise<void> {
    try {
      const entityId = meta.resolveId(res);
      await this.audit.recordEvent({
        actorType,
        actorId: user?.id ?? null,
        eventType: meta.eventType,
        entityType: meta.entityType,
        entityId,
        payload: (res && typeof res === 'object' ? (res as Record<string, unknown>) : { value: res }),
        correlationId: currentTraceId(),
        ruleVersion: meta.ruleVersion?.(res) ?? null,
      });
    } catch (err) {
      this.logger.warn(
        `audit interceptor 기록 실패(흡수): ${meta.eventType} — ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
    }
  }
}

/** 활성 OTel span 의 trace_id(없으면 undefined). */
export function currentTraceId(): string | undefined {
  const span = trace.getActiveSpan();
  const id = span?.spanContext().traceId;
  return id && id !== '00000000000000000000000000000000' ? id : undefined;
}
