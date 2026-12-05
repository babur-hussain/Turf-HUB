import { ExecutionContext, Injectable } from '@nestjs/common';
import { ThrottlerException, ThrottlerGuard, ThrottlerLimitDetail } from '@nestjs/throttler';

/**
 * Global pre-authentication IP & burst throttler guard.
 * Stops DDoS, invalid-JWT floods, credential stuffing, and public endpoint scraping
 * before token verification or database queries execute.
 */
@Injectable()
export class AppThrottlerGuard extends ThrottlerGuard {
  protected async getTracker(req: Record<string, any>): Promise<string> {
    const clientIp = req.ip || req.socket?.remoteAddress || 'unknown';
    return `ip:${clientIp}`;
  }

  protected async shouldSkip(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest();
    const path: string = (req?.path || req?.originalUrl || '').split('?')[0];
    // Exempt lightweight ALB target-group liveness/readiness probes (not /health/deep)
    if (
      path === '/v1/health/live' ||
      path === '/v1/health/ready' ||
      path === '/health/live' ||
      path === '/health/ready'
    ) {
      return true;
    }
    return super.shouldSkip(context);
  }

  protected async throwThrottlingException(
    context: ExecutionContext,
    throttlerLimitDetail: ThrottlerLimitDetail,
  ): Promise<void> {
    const res = context.switchToHttp().getResponse();
    if (res && typeof res.setHeader === 'function' && throttlerLimitDetail.timeToBlockExpire > 0) {
      res.setHeader('Retry-After', String(throttlerLimitDetail.timeToBlockExpire));
    }
    throw new ThrottlerException(
      JSON.stringify({
        code: 'RATE_LIMIT_EXCEEDED',
        message: 'Too many requests. Please slow down and try again shortly.',
        retryAfterSeconds:
          throttlerLimitDetail.timeToBlockExpire || throttlerLimitDetail.timeToExpire,
      }),
    );
  }
}
