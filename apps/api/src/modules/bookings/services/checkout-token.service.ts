import { Injectable, Logger, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';

export interface CheckoutTokenPayload {
  bookingId: string;
  userId: string;
  orderId: string;
  exp: number;
}

/**
 * Issues and verifies short-lived HMAC-SHA256 tokens scoping public checkout
 * HTML & callback sync requests to a specific booking, user, and gateway order.
 */
@Injectable()
export class CheckoutTokenService {
  private readonly logger = new Logger(CheckoutTokenService.name);
  private readonly fallbackEphemeralSecret = crypto.randomBytes(32).toString('hex');

  constructor(private readonly config: ConfigService) {}

  private getSecret(): string {
    const configured =
      this.config.get<string>('CHECKOUT_TOKEN_SECRET') ||
      this.config.get<string>('JWT_SECRET') ||
      this.config.get<string>('RAZORPAY_KEY_SECRET');

    if (configured && configured.length >= 16) {
      return configured;
    }

    if (process.env.NODE_ENV === 'production') {
      throw new Error(
        'Missing CHECKOUT_TOKEN_SECRET / JWT_SECRET / RAZORPAY_KEY_SECRET in production environment.',
      );
    }

    this.logger.warn(
      'Using ephemeral checkout token secret in non-production environment. Set CHECKOUT_TOKEN_SECRET.',
    );
    return this.fallbackEphemeralSecret;
  }

  signToken(payload: Omit<CheckoutTokenPayload, 'exp'>, ttlSeconds = 900): string {
    const fullPayload: CheckoutTokenPayload = {
      bookingId: payload.bookingId,
      userId: payload.userId,
      orderId: payload.orderId,
      exp: Math.floor(Date.now() / 1000) + ttlSeconds,
    };
    const encoded = Buffer.from(JSON.stringify(fullPayload), 'utf8').toString('base64url');
    const sig = crypto.createHmac('sha256', this.getSecret()).update(encoded).digest('base64url');
    return `${encoded}.${sig}`;
  }

  verifyToken(token: string | undefined, expectedBookingId: string): CheckoutTokenPayload {
    if (!token || typeof token !== 'string' || !token.includes('.')) {
      throw new UnauthorizedException({
        code: 'CHECKOUT_TOKEN_INVALID',
        message: 'Missing or invalid checkout session token.',
      });
    }

    const parts = token.split('.');
    if (parts.length !== 2 || !parts[0] || !parts[1]) {
      throw new UnauthorizedException({
        code: 'CHECKOUT_TOKEN_INVALID',
        message: 'Malformed checkout session token.',
      });
    }

    const [encoded, providedSig] = parts;
    const expectedSig = crypto
      .createHmac('sha256', this.getSecret())
      .update(encoded)
      .digest('base64url');

    const providedBuf = Buffer.from(providedSig, 'utf8');
    const expectedBuf = Buffer.from(expectedSig, 'utf8');

    if (
      providedBuf.length !== expectedBuf.length ||
      !crypto.timingSafeEqual(providedBuf, expectedBuf)
    ) {
      throw new UnauthorizedException({
        code: 'CHECKOUT_TOKEN_INVALID',
        message: 'Checkout session token signature verification failed.',
      });
    }

    let parsed: CheckoutTokenPayload;
    try {
      parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    } catch {
      throw new UnauthorizedException({
        code: 'CHECKOUT_TOKEN_INVALID',
        message: 'Unreadable checkout session token.',
      });
    }

    if (
      !parsed.bookingId ||
      parsed.bookingId !== expectedBookingId ||
      !parsed.exp ||
      parsed.exp < Math.floor(Date.now() / 1000)
    ) {
      throw new UnauthorizedException({
        code: 'CHECKOUT_TOKEN_EXPIRED',
        message: 'Checkout session has expired. Please reopen payment from the app.',
      });
    }

    return parsed;
  }
}
