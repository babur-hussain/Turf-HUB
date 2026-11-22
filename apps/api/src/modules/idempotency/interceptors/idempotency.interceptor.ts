import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
  BadRequestException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Observable, of } from 'rxjs';
import { tap } from 'rxjs/operators';
import { Response } from 'express';
import { IDEMPOTENT_KEY, IdempotentOptions } from '../decorators/idempotent.decorator';
import { IdempotencyService } from '../services/idempotency.service';
import { IDEMPOTENCY_HEADER } from '@turfhub/shared';

@Injectable()
export class IdempotencyInterceptor implements NestInterceptor {
  constructor(
    private readonly reflector: Reflector,
    private readonly idempotencyService: IdempotencyService,
  ) {}

  async intercept(context: ExecutionContext, next: CallHandler): Promise<Observable<any>> {
    const handler = context.getHandler();
    const idempotentOptions = this.reflector.get<IdempotentOptions>(IDEMPOTENT_KEY, handler);

    // If endpoint is not decorated and header is not present, skip
    const req = context.switchToHttp().getRequest();
    const res: Response = context.switchToHttp().getResponse();

    const idempotencyKey =
      (req.headers[IDEMPOTENCY_HEADER] as string) ||
      (req.headers['idempotency-key'] as string) ||
      (req.headers['x-idempotency-key'] as string);

    if (idempotentOptions?.required && !idempotencyKey) {
      throw new BadRequestException({
        statusCode: 400,
        code: 'IDEMPOTENCY_KEY_REQUIRED',
        message: 'Idempotency-Key header is required for this operation.',
      });
    }

    if (!idempotencyKey) {
      return next.handle();
    }

    const userId = req.user?.userId;
    const requestPath = req.originalUrl || req.url;
    const requestBody = req.body;

    const lockResult = await this.idempotencyService.lockOrCheck(
      userId,
      idempotencyKey,
      requestPath,
      requestBody,
    );

    if (lockResult.isReplay) {
      res.status(lockResult.statusCode || 200);
      res.setHeader('X-Idempotent-Replay', 'true');
      return of(lockResult.responseBody);
    }

    return next.handle().pipe(
      tap(async responseData => {
        if (lockResult.saveResponse) {
          const statusCode = res.statusCode || 200;
          await lockResult.saveResponse(statusCode, responseData);
        }
      }),
    );
  }
}
