import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';
import { REQUEST_ID_HEADER } from '../middleware/request-id.middleware';

export interface ErrorResponseEnvelope {
  code: string;
  message: string;
  details?: unknown;
  timestamp: string;
  path: string;
  requestId?: string;
}

function sanitizeUrlPathForLogs(rawUrl: string): string {
  const [rawPath, rawQuery] = rawUrl.split('?');
  const safePath = (rawPath || '/').replace(
    /(\/matches\/)([A-Za-z0-9_-]{20,})(?=\/|$)/g,
    (_, prefix: string, idOrToken: string) =>
      /^[a-f0-9]{24}$/i.test(idOrToken) ? `${prefix}${idOrToken}` : `${prefix}[TOKEN_REDACTED]`,
  );
  if (!rawQuery) return safePath;
  const params = new URLSearchParams(rawQuery);
  for (const sensitiveKey of ['deviceToken', 'secret', 'token', 'code', 'claimCode']) {
    if (params.has(sensitiveKey)) {
      params.set(sensitiveKey, 'REDACTED');
    }
  }
  return `${safePath}?${params.toString()}`;
}

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    const requestId = String(
      (request.headers[REQUEST_ID_HEADER] as string) || request.id || 'unknown',
    );

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let code = 'INTERNAL_SERVER_ERROR';
    let message = 'An unexpected internal error occurred';
    let details: unknown = undefined;

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const res = exception.getResponse();

      if (typeof res === 'string') {
        message = res;
        code = HttpStatus[status] || 'HTTP_ERROR';
      } else if (typeof res === 'object' && res !== null) {
        const resObj = res as Record<string, unknown>;
        message = (resObj.message as string) || exception.message;
        code =
          (resObj.error as string) || (resObj.code as string) || HttpStatus[status] || 'HTTP_ERROR';
        details = resObj.details || (Array.isArray(resObj.message) ? resObj.message : undefined);
      }
    } else if (exception instanceof Error) {
      const isProd = process.env.NODE_ENV === 'production';
      if (!isProd) {
        message = exception.message;
      }
      this.logger.error(`Unhandled error [${requestId}]: ${exception.message}`, exception.stack);
    }

    const errorPayload: ErrorResponseEnvelope = {
      code,
      message: Array.isArray(message) ? message.join(', ') : message,
      details,
      timestamp: new Date().toISOString(),
      path: sanitizeUrlPathForLogs(request.url),
      requestId,
    };

    response.status(status).json(errorPayload);
  }
}
