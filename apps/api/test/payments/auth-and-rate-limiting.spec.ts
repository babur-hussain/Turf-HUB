import 'reflect-metadata';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { ThrottlerException } from '@nestjs/throttler';
import { UserRole } from '@turfhub/shared';
import { IS_PUBLIC_KEY } from '../../src/common/decorators/public.decorator';
import { ROLES_KEY } from '../../src/common/decorators/roles.decorator';
import { UserRateLimitGuard } from '../../src/common/guards/user-rate-limit.guard';
import { AppThrottlerGuard } from '../../src/common/guards/app-throttler.guard';
import { AdminSecurityGuard } from '../../src/common/guards/admin-security.guard';
import { RedisThrottlerStorageService } from '../../src/common/throttler/redis-throttler-storage.service';
import { DevSimulationController } from '../../src/modules/bookings/controllers/dev-simulation.controller';
import { DevRazorpaySimulationController } from '../../src/modules/payments/razorpay/dev-simulation.controller';
import { DevOutboxController } from '../../src/modules/notifications/controllers/dev-outbox.controller';
import { HealthController } from '../../src/health/health.controller';
import { PlayerBookingController } from '../../src/modules/bookings/controllers/player-booking.controller';
import { AuthController } from '../../src/modules/auth/auth.controller';
import { OwnerTenantController } from '../../src/modules/tenants/controllers/owner-tenant.controller';
import { StorageController } from '../../src/modules/storage/storage.controller';
import { TvDisplayController } from '../../src/modules/scoring/controllers/tv-display.controller';

describe('API Authentication & Rate Limiting Hardening', () => {
  const originalNodeEnv = process.env.NODE_ENV;

  afterEach(() => {
    process.env.NODE_ENV = originalNodeEnv;
    vi.restoreAllMocks();
  });

  describe('1. Route Authentication & Authorization Metadata', () => {
    const reflector = new Reflector();

    it('removes @Public() and requires ADMIN role on all dev/* controllers', () => {
      for (const Ctrl of [
        DevSimulationController,
        DevRazorpaySimulationController,
        DevOutboxController,
      ]) {
        const classPublic = reflector.get<boolean>(IS_PUBLIC_KEY, Ctrl);
        expect(classPublic).not.toBe(true);

        const roles = reflector.get<UserRole[]>(ROLES_KEY, Ctrl);
        expect(roles).toEqual([UserRole.ADMIN]);

        for (const prop of Object.getOwnPropertyNames(Ctrl.prototype)) {
          if (prop === 'constructor') continue;
          const handler = (Ctrl.prototype as any)[prop];
          if (typeof handler === 'function') {
            expect(reflector.get<boolean>(IS_PUBLIC_KEY, handler)).not.toBe(true);
          }
        }
      }
    });

    it('blocks dev booking simulation endpoints in production with 404 NotFoundException', async () => {
      process.env.NODE_ENV = 'production';
      const devBookingCtrl = new DevSimulationController({} as any);
      await expect(devBookingCtrl.simulatePayment('65f000000000000000000001')).rejects.toThrow(
        NotFoundException,
      );
      await expect(
        devBookingCtrl.simulatePaymentFailure('65f000000000000000000001'),
      ).rejects.toThrow(NotFoundException);
      await expect(devBookingCtrl.simulateExpiry('65f000000000000000000001')).rejects.toThrow(
        NotFoundException,
      );
      await expect(devBookingCtrl.simulateLatePayment('65f000000000000000000001')).rejects.toThrow(
        NotFoundException,
      );
      await expect(
        devBookingCtrl.simulatePaymentMismatch('65f000000000000000000001'),
      ).rejects.toThrow(NotFoundException);
    });

    it('keeps /health/live & /health/ready public while protecting /health/deep as ADMIN only', () => {
      expect(reflector.get<boolean>(IS_PUBLIC_KEY, HealthController)).not.toBe(true);
      expect(reflector.get<boolean>(IS_PUBLIC_KEY, HealthController.prototype.getHealth)).toBe(
        true,
      );
      expect(reflector.get<boolean>(IS_PUBLIC_KEY, HealthController.prototype.getLive)).toBe(true);
      expect(reflector.get<boolean>(IS_PUBLIC_KEY, HealthController.prototype.getReady)).toBe(true);

      expect(reflector.get<boolean>(IS_PUBLIC_KEY, HealthController.prototype.getDeep)).not.toBe(
        true,
      );
      expect(reflector.get<UserRole[]>(ROLES_KEY, HealthController.prototype.getDeep)).toEqual([
        UserRole.ADMIN,
      ]);
    });

    it('AdminSecurityGuard enforces admin protections on /admin, /dev, and /health/deep without trusting X-Forwarded-For', () => {
      const cfg = new ConfigService({ ADMIN_ALLOWED_IPS: '10.0.0.5' });
      const guard = new AdminSecurityGuard(cfg);

      for (const path of [
        '/v1/admin/users',
        '/v1/dev/bookings/1/simulate-payment',
        '/v1/health/deep',
      ]) {
        const ctx: any = {
          switchToHttp: () => ({
            getRequest: () => ({
              path,
              ip: '203.0.113.99',
              headers: { 'x-forwarded-for': '10.0.0.5' }, // spoofed header must be ignored
              socket: { remoteAddress: '203.0.113.99' },
            }),
          }),
        };
        expect(() => guard.canActivate(ctx)).toThrow(ForbiddenException);
      }
    });
  });

  describe('2. Multi-Tier Rate Limiting (IP + Per-User)', () => {
    it('applies explicit @Throttle metadata on sensitive auth, booking, upload, tenant, and TV routes', () => {
      const checkThrottle = (fn: any, expectedLimit: number, expectedTtl: number) => {
        expect(Reflect.getMetadata('THROTTLER:LIMITdefault', fn)).toBe(expectedLimit);
        expect(Reflect.getMetadata('THROTTLER:TTLdefault', fn)).toBe(expectedTtl);
      };

      checkThrottle(AuthController.prototype.createSession, 10, 60000);
      checkThrottle(AuthController.prototype.logout, 15, 60000);
      checkThrottle(AuthController.prototype.getPhoneVerifyPage, 10, 60000);
      checkThrottle(PlayerBookingController.prototype.createBooking, 10, 60000);
      checkThrottle(PlayerBookingController.prototype.cancelBooking, 10, 60000);
      checkThrottle(PlayerBookingController.prototype.sendWhatsAppPass, 5, 60000);
      checkThrottle(PlayerBookingController.prototype.getCheckoutPage, 20, 60000);
      checkThrottle(PlayerBookingController.prototype.syncPublicPayment, 15, 60000);
      checkThrottle(StorageController.prototype.getPresignedUploadUrl, 15, 60000);
      checkThrottle(OwnerTenantController.prototype.registerTenant, 5, 3600000);
      checkThrottle(TvDisplayController.prototype.pairStatus, 30, 60000);
    });

    it('UserRateLimitGuard blocks an authenticated abuser even when rotating IPs', async () => {
      const cfg = new ConfigService({ REDIS_URL: '' });
      const storage = new RedisThrottlerStorageService(cfg);
      const reflector = new Reflector();
      const guard = new UserRateLimitGuard(reflector, storage);

      class FakeController {
        createBooking() {}
      }
      Reflect.defineMetadata('THROTTLER:LIMITdefault', 2, FakeController.prototype.createBooking);
      Reflect.defineMetadata('THROTTLER:TTLdefault', 60000, FakeController.prototype.createBooking);

      const makeCtx = (ip: string): any => ({
        getType: () => 'http',
        getClass: () => FakeController,
        getHandler: () => FakeController.prototype.createBooking,
        switchToHttp: () => ({
          getRequest: () => ({
            ip,
            user: { userId: 'attacker_usr_99' },
          }),
          getResponse: () => ({ setHeader: vi.fn() }),
        }),
      });

      // Attacker changes IP on every call, still caught under user:attacker_usr_99
      expect(await guard.canActivate(makeCtx('198.51.100.1'))).toBe(true);
      expect(await guard.canActivate(makeCtx('198.51.100.2'))).toBe(true);
      await expect(guard.canActivate(makeCtx('198.51.100.3'))).rejects.toThrow(ThrottlerException);
    });

    it('AppThrottlerGuard exempts /health/live & /health/ready probes while throttling /health/deep and normal routes', async () => {
      const storage = new RedisThrottlerStorageService(new ConfigService({}));
      const reflector = new Reflector();
      const guard = new AppThrottlerGuard({ throttlers: [] } as any, storage as any, reflector);

      const makeCtx = (path: string): any => ({
        getType: () => 'http',
        getClass: () => HealthController,
        getHandler: () => HealthController.prototype.getLive,
        switchToHttp: () => ({
          getRequest: () => ({ path, ip: '1.2.3.4' }),
          getResponse: () => ({}),
        }),
      });

      expect(await (guard as any).shouldSkip(makeCtx('/v1/health/live'))).toBe(true);
      expect(await (guard as any).shouldSkip(makeCtx('/v1/health/ready'))).toBe(true);
      expect(await (guard as any).shouldSkip(makeCtx('/v1/health/deep'))).toBe(false);
      expect(await (guard as any).shouldSkip(makeCtx('/v1/bookings'))).toBe(false);

      const tracker = await (guard as any).getTracker({
        ip: '198.51.100.42',
        headers: { 'x-forwarded-for': '127.0.0.1' },
      });
      expect(tracker).toBe('ip:198.51.100.42');
    });

    it('RedisThrottlerStorageService bounds in-memory fallback map to prevent OOM DoS', async () => {
      const storage = new RedisThrottlerStorageService(new ConfigService({}));
      // Force fallback path by ensuring isRedisConnected is false
      (storage as any).isRedisConnected = false;

      // Seed 25,005 unique keys and confirm size never exceeds MAX_MEMORY_KEYS (25000)
      for (let i = 0; i < 25005; i++) {
        await storage.increment(`ip:attacker-${i}`, 60000, 100, 0, 'default');
      }
      expect((storage as any).memoryFallback.size).toBeLessThanOrEqual(25000);
    });
  });

  describe('3. Hosted Mobile Phone OTP Verification Bridge', () => {
    it('rejects open-redirect callback URLs and invalid phone inputs while serving hardened Firebase Recaptcha HTML', () => {
      const cfg = new ConfigService({
        NODE_ENV: 'production',
        FIREBASE_WEB_API_KEY: 'AIzaSyTestPublicKey123',
        FIREBASE_PROJECT_ID: 'turfhub-28d92',
        FIREBASE_AUTH_DOMAIN: 'turfhub-28d92.firebaseapp.com',
      });
      const authCtrl = new AuthController({} as any, cfg);
      const res: any = { setHeader: vi.fn(), send: vi.fn() };

      expect(() =>
        authCtrl.getPhoneVerifyPage('9876543210', 'https://evil.attacker.com/steal', res),
      ).toThrow(BadRequestException);

      expect(() =>
        authCtrl.getPhoneVerifyPage(
          '<script>alert(1)</script>',
          'turfhub-player://auth-callback',
          res,
        ),
      ).toThrow(BadRequestException);

      authCtrl.getPhoneVerifyPage('9876543210', 'turfhub-owner://auth-callback', res);
      expect(res.setHeader).toHaveBeenCalledWith('X-Frame-Options', 'DENY');
      expect(res.setHeader).toHaveBeenCalledWith(
        'Content-Security-Policy',
        expect.stringContaining('https://www.google.com'),
      );
      expect(res.send).toHaveBeenCalledWith(
        expect.stringContaining('firebase.auth.PhoneAuthProvider'),
      );
      expect(res.send).toHaveBeenCalledWith(expect.stringContaining('+919876543210'));
    });
  });
});
