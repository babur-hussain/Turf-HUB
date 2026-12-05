import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ThrottlerException } from '@nestjs/throttler';
import { RedisThrottlerStorageService } from '../throttler/redis-throttler-storage.service';

/**
 * Post-authentication per-user rate limit guard.
 * Tracks authenticated callers by verified `req.user.userId` (ignoring IP rotation / proxy hopping)
 * across both a tight short-window burst cap and per-endpoint/default minute ceilings.
 */
@Injectable()
export class UserRateLimitGuard implements CanActivate {
  private readonly USER_BURST_LIMIT = 30;
  private readonly USER_BURST_TTL_MS = 10000;
  private readonly USER_DEFAULT_LIMIT = 120;
  private readonly USER_DEFAULT_TTL_MS = 60000;

  constructor(
    private readonly reflector: Reflector,
    private readonly storage: RedisThrottlerStorageService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== 'http') {
      return true;
    }

    const req = context.switchToHttp().getRequest();
    const res = context.switchToHttp().getResponse();
    const userId: string | undefined = req?.user?.userId;
    if (!userId) {
      return true;
    }

    const skipDefault = Boolean(
      this.reflector.getAllAndOverride<boolean>('THROTTLER:SKIPdefault', [
        context.getHandler(),
        context.getClass(),
      ]),
    );
    const skipBurst = Boolean(
      this.reflector.getAllAndOverride<boolean>('THROTTLER:SKIPburst', [
        context.getHandler(),
        context.getClass(),
      ]),
    );
    if (skipDefault && skipBurst) {
      return true;
    }

    const controllerName = context.getClass()?.name || 'Ctrl';
    const handlerName = context.getHandler()?.name || 'handler';
    const routeKey = `${controllerName}.${handlerName}`;

    // Read @Throttle({ default: { limit, ttl }, burst: ... }) metadata set by @nestjs/throttler
    const customLimit = this.reflector.getAllAndOverride<number>('THROTTLER:LIMITdefault', [
      context.getHandler(),
      context.getClass(),
    ]);
    const customTtl = this.reflector.getAllAndOverride<number>('THROTTLER:TTLdefault', [
      context.getHandler(),
      context.getClass(),
    ]);

    const limit =
      typeof customLimit === 'number' && customLimit > 0 ? customLimit : this.USER_DEFAULT_LIMIT;
    const ttl =
      typeof customTtl === 'number' && customTtl > 0 ? customTtl : this.USER_DEFAULT_TTL_MS;

    // 1. Short-window burst check across all endpoints for this authenticated user
    if (!skipBurst) {
      const burstRecord = await this.storage.increment(
        `usr:${userId}`,
        this.USER_BURST_TTL_MS,
        this.USER_BURST_LIMIT,
        0,
        'user_burst',
      );
      if (burstRecord.isBlocked) {
        if (res && typeof res.setHeader === 'function') {
          res.setHeader(
            'Retry-After',
            String(burstRecord.timeToBlockExpire || burstRecord.timeToExpire),
          );
        }
        throw new ThrottlerException(
          JSON.stringify({
            code: 'USER_RATE_LIMIT_EXCEEDED',
            message: 'Burst rate limit exceeded for account. Please wait a few seconds.',
          }),
        );
      }
    }

    // 2. Per-endpoint (when @Throttle specified) or account-wide minute check
    if (!skipDefault) {
      const bucketKey =
        typeof customLimit === 'number' ? `usr:${userId}:${routeKey}` : `usr:${userId}`;
      const mainRecord = await this.storage.increment(bucketKey, ttl, limit, 0, 'user_default');
      if (mainRecord.isBlocked) {
        if (res && typeof res.setHeader === 'function') {
          res.setHeader(
            'Retry-After',
            String(mainRecord.timeToBlockExpire || mainRecord.timeToExpire),
          );
        }
        throw new ThrottlerException(
          JSON.stringify({
            code: 'USER_RATE_LIMIT_EXCEEDED',
            message: 'Account request rate limit exceeded. Please try again shortly.',
          }),
        );
      }
    }

    return true;
  }
}
