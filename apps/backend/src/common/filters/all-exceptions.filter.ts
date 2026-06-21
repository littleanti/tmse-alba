import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';

interface RequestWithId extends Request {
  requestId?: string;
}

interface ErrorResponseBody {
  statusCode: number;
  error: string;
  message: string | string[];
  requestId: string;
  timestamp: string;
}

/**
 * 모든 예외를 일관된 JSON 에러 포맷으로 변환한다.
 * 5xx 는 error 레벨로 로깅하고 requestId 를 응답 헤더/본문에 반영한다.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Exception');

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<RequestWithId>();
    const requestId = req.requestId ?? 'unknown';

    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;

    const { error, message } = this.extract(exception, status);

    const body: ErrorResponseBody = {
      statusCode: status,
      error,
      message,
      requestId,
      timestamp: new Date().toISOString(),
    };

    if (status >= HttpStatus.INTERNAL_SERVER_ERROR) {
      this.logger.error(
        JSON.stringify({ requestId, statusCode: status, error, message }),
        exception instanceof Error ? exception.stack : undefined,
      );
    }

    if (!res.getHeader('x-request-id')) {
      res.setHeader('x-request-id', requestId);
    }
    res.status(status).json(body);
  }

  private extract(
    exception: unknown,
    status: number,
  ): { error: string; message: string | string[] } {
    if (exception instanceof HttpException) {
      const response = exception.getResponse();
      if (typeof response === 'string') {
        return { error: exception.name, message: response };
      }
      if (typeof response === 'object' && response !== null) {
        const r = response as { error?: string; message?: string | string[] };
        return {
          error: r.error ?? exception.name,
          message: r.message ?? exception.message,
        };
      }
      return { error: exception.name, message: exception.message };
    }

    return {
      error: 'InternalServerError',
      message:
        status === HttpStatus.INTERNAL_SERVER_ERROR
          ? 'internal server error'
          : exception instanceof Error
            ? exception.message
            : 'unknown error',
    };
  }
}
