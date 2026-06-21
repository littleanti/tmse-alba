import { Injectable, Logger, NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { maskPII } from '../../modules/audit/hash/payload-hasher';

/**
 * PiiMaskMiddleware (03_IMPL §M9.6/§M9.10 운영 하드닝) — 로그 PII 마스킹.
 *
 * 요청 단위로 마스킹된 요청 메타(method/path/마스킹된 body 요약)를 구조화 로그로 남긴다.
 * 전화/계좌/좌표/이름 등 PII 는 payload-hasher.maskPII 규칙으로 마스킹 후에만 출력한다(T-10).
 * 응답 본문은 로깅하지 않는다(과다 로깅·PII 노출 방지). 실 운영은 로거 트랜스포트에 동일 마스킹을 적용한다.
 */
@Injectable()
export class PiiMaskMiddleware implements NestMiddleware {
  private readonly logger = new Logger('HTTP');

  use(req: Request, _res: Response, next: NextFunction): void {
    try {
      const body = req.body as unknown;
      const maskedBody =
        body && typeof body === 'object'
          ? maskPII(body as Record<string, unknown>)
          : undefined;
      this.logger.debug(
        `${req.method} ${req.originalUrl ?? req.url}${
          maskedBody ? ` body=${JSON.stringify(maskedBody)}` : ''
        }`,
      );
    } catch {
      // 로깅 실패는 요청 처리를 막지 않는다.
    }
    next();
  }
}
