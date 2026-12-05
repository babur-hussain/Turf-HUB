import 'reflect-metadata';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { Types } from 'mongoose';
import { BOOKING_ADDONS_CATALOG, CouponDiscountType } from '@turfhub/shared';
import { BookingService } from '../../src/modules/bookings/services/booking.service';
import { BookingCheckinService } from '../../src/modules/bookings/services/booking-checkin.service';
import { CreateBookingDto } from '../../src/modules/bookings/dto/create-booking.dto';
import { FirebaseAdminService } from '../../src/firebase/firebase.module';
import { FirebaseAuthGuard } from '../../src/common/guards/firebase-auth.guard';
import { WhatsAppWebhookController } from '../../src/modules/notifications/webhooks/whatsapp-webhook.controller';
import { LoomiFlowWebhookController } from '../../src/modules/notifications/webhooks/loomiflow-webhook.controller';
import { SesWebhookController } from '../../src/modules/notifications/webhooks/ses-webhook.controller';
import { StorageController } from '../../src/modules/storage/storage.controller';
import { PresignedUploadDto } from '../../src/modules/storage/dto/presigned-upload.dto';
import { UsersService } from '../../src/modules/users/users.service';
import { UpdateProfileDto } from '../../src/modules/users/dto/update-profile.dto';
import { MetricsController } from '../../src/modules/metrics/metrics.controller';
import { escapeRegex } from '../../src/common/utils/regex.util';

describe('Platform Security Hardening Suite', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.restoreAllMocks();
  });

  describe('1. Payment & Pricing Integrity (Burp Suite Add-On & Coupon Tampering)', () => {
    function buildBookingService(
      couponDoc: any = null,
      priorBookingCount = 0,
      couponRedemptionCount = 0,
    ) {
      const groundId = new Types.ObjectId();
      const venueId = new Types.ObjectId();
      const tenantId = new Types.ObjectId();
      const slotId = new Types.ObjectId();
      const futureStart = new Date(Date.now() + 3600_000 * 4);
      const futureEnd = new Date(futureStart.getTime() + 3600_000);

      const bookingModel: any = function (doc: any) {
        return {
          _id: new Types.ObjectId(),
          ...doc,
          save: vi.fn().mockResolvedValue(undefined),
        };
      };
      bookingModel.findOne = vi.fn().mockResolvedValue(null);
      bookingModel.countDocuments = vi.fn().mockImplementation((filter: any) => {
        if (filter && 'couponCode' in filter) {
          return Promise.resolve(couponRedemptionCount);
        }
        if (filter?.status && typeof filter.status === 'object' && '$in' in filter.status) {
          return Promise.resolve(priorBookingCount);
        }
        return Promise.resolve(0);
      });
      bookingModel.updateOne = vi.fn().mockResolvedValue({ modifiedCount: 1 });

      const slotModel: any = {
        find: vi.fn().mockResolvedValue([
          {
            _id: slotId,
            groundId,
            startTime: futureStart,
            endTime: futureEnd,
            status: 'AVAILABLE',
          },
        ]),
      };

      const groundModel: any = {
        findById: vi.fn().mockResolvedValue({
          _id: groundId,
          venueId,
          tenantId,
          bookingCutoffMinutes: 30,
          sport: 'Football',
        }),
      };

      const venueModel: any = {
        findById: vi.fn().mockResolvedValue({
          _id: venueId,
          tenantId,
          name: 'Arena One',
          address: { city: 'Betul' },
        }),
      };

      const userModel: any = {
        findById: vi.fn().mockResolvedValue({
          _id: new Types.ObjectId(),
          name: 'Player',
          phone: '+919876543210',
        }),
      };

      const paymentModel: any = function (doc: any) {
        return {
          _id: new Types.ObjectId(),
          ...doc,
          save: vi.fn().mockResolvedValue(undefined),
        };
      };
      paymentModel.updateOne = vi.fn().mockResolvedValue({ modifiedCount: 1 });

      const bookingQuoteService: any = {
        quoteForOwner: vi.fn().mockResolvedValue({
          totalPaise: 120000, // ₹1200
          breakdown: { baseAmountPaise: 120000, rulesApplied: [] },
        }),
      };

      const slotRepo: any = {
        holdSlots: vi.fn().mockResolvedValue([]),
        releaseHold: vi.fn().mockResolvedValue({}),
      };

      const paymentGateway: any = {
        getMode: () => 'razorpay',
        createOrder: vi.fn().mockResolvedValue({
          orderId: 'order_test_123',
          amountPaise: 140000,
          currency: 'INR',
          receipt: 'TH-123',
          gateway: 'razorpay',
        }),
      };

      const couponModel: any = {
        findOne: vi.fn().mockReturnValue({
          setOptions: vi.fn().mockReturnValue({
            exec: vi.fn().mockResolvedValue(couponDoc),
          }),
        }),
        findOneAndUpdate: vi.fn().mockResolvedValue(couponDoc || {}),
        updateOne: vi.fn().mockResolvedValue({ modifiedCount: 1 }),
      };

      const session = {
        withTransaction: async (fn: () => Promise<any>) => fn(),
        endSession: vi.fn().mockResolvedValue(undefined),
        inTransaction: () => false,
        abortTransaction: vi.fn(),
        commitTransaction: vi.fn(),
        startTransaction: vi.fn(),
      };
      const connection: any = {
        startSession: vi.fn().mockResolvedValue(session),
      };

      const svc = new BookingService(
        bookingModel,
        slotModel,
        groundModel,
        venueModel,
        userModel,
        paymentModel,
        {} as any,
        {} as any,
        slotRepo,
        bookingQuoteService,
        { transition: vi.fn(), emitTransitionEvent: vi.fn() } as any,
        {
          generateQrData: vi.fn().mockResolvedValue({ token: 'qr', expiresAt: new Date() }),
        } as any,
        paymentGateway,
        {} as any,
        connection,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        couponModel,
      );

      return { svc, groundId, slotId, bookingModel, paymentGateway, couponModel };
    }

    it('rejects client-forged add-on prices (Burp Suite pricePaise tampering)', async () => {
      const { svc, groundId, slotId } = buildBookingService();

      await expect(
        svc.createOnlineBooking(
          new Types.ObjectId().toString(),
          {
            groundId: groundId.toString(),
            slotIds: [slotId.toString()],
            customer: { name: 'Attacker', phone: '+919876543210' },
            addOns: [{ id: 'ball', name: 'Match Ball Rental', pricePaise: 1, quantity: 1 }],
          } as any,
          'idem-tamper-addon-1',
        ),
      ).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'PRICE_TAMPERING_DETECTED' }),
      });
    });

    it('rejects unknown add-on IDs not present in BOOKING_ADDONS_CATALOG', async () => {
      const { svc, groundId, slotId } = buildBookingService();

      await expect(
        svc.createOnlineBooking(
          new Types.ObjectId().toString(),
          {
            groundId: groundId.toString(),
            slotIds: [slotId.toString()],
            customer: { name: 'Attacker', phone: '+919876543210' },
            addOns: [{ id: 'fake_negative_discount', pricePaise: -99900, quantity: 1 }],
          } as any,
          'idem-invalid-addon-1',
        ),
      ).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'INVALID_ADDON' }),
      });
    });

    it('computes authoritative add-on prices server-side when client sends id + quantity only', async () => {
      const { svc, groundId, slotId, paymentGateway } = buildBookingService();

      const res = await svc.createOnlineBooking(
        new Types.ObjectId().toString(),
        {
          groundId: groundId.toString(),
          slotIds: [slotId.toString()],
          customer: { name: 'Player', phone: '+919876543210' },
          addOns: [{ id: 'ball', quantity: 2 }],
        } as any,
        'idem-valid-addon-1',
      );

      // Base 120000 + 2 * BOOKING_ADDONS_CATALOG.ball.pricePaise (10000) = 140000
      expect(res.totalPaise).toBe(120000 + BOOKING_ADDONS_CATALOG.ball!.pricePaise * 2);
      expect(paymentGateway.createOrder).toHaveBeenCalledWith(
        expect.objectContaining({ amountPaise: 140000 }),
      );
    });

    it('rejects legacy hardcoded coupons (FIRSTMATCH/TURF100) if not backed by active DB coupon', async () => {
      const { svc, groundId, slotId } = buildBookingService(null);

      await expect(
        svc.createOnlineBooking(
          new Types.ObjectId().toString(),
          {
            groundId: groundId.toString(),
            slotIds: [slotId.toString()],
            customer: { name: 'Player', phone: '+919876543210' },
            couponCode: 'FIRSTMATCH',
          } as any,
          'idem-legacy-coupon',
        ),
      ).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'COUPON_INVALID' }),
      });
    });

    it('enforces single-use perUserLimit and firstMatchOnly on DB coupons and enforces 100 paise floor', async () => {
      const userId = new Types.ObjectId().toString();
      const firstMatchCoupon = {
        _id: new Types.ObjectId(),
        code: 'FIRSTMATCH',
        active: true,
        validFrom: new Date(Date.now() - 60_000),
        validTo: new Date(Date.now() + 86400_000),
        usageLimit: 100,
        usedCount: 0,
        perUserLimit: 1,
        firstMatchOnly: true,
        minOrderPaise: 50000,
        discountType: CouponDiscountType.FLAT_PAISE,
        discountValue: 150000, // huge flat discount exceeding ₹1200
        redeemedByUserIds: [],
      };

      // Case A: User already has prior booking -> blocked by COUPON_FIRST_MATCH_ONLY
      const returningSetup = buildBookingService(firstMatchCoupon, 1);
      await expect(
        returningSetup.svc.createOnlineBooking(
          userId,
          {
            groundId: returningSetup.groundId.toString(),
            slotIds: [returningSetup.slotId.toString()],
            customer: { name: 'Repeat', phone: '+919876543210' },
            couponCode: 'FIRSTMATCH',
          } as any,
          'idem-first-match-deny',
        ),
      ).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'COUPON_FIRST_MATCH_ONLY' }),
      });

      // Case B: User already redeemed -> blocked by COUPON_USER_LIMIT_REACHED
      const repeatRedeemCoupon = {
        ...firstMatchCoupon,
        firstMatchOnly: false,
        redeemedByUserIds: [userId],
      };
      const repeatSetup = buildBookingService(repeatRedeemCoupon, 0, 1);
      await expect(
        repeatSetup.svc.createOnlineBooking(
          userId,
          {
            groundId: repeatSetup.groundId.toString(),
            slotIds: [repeatSetup.slotId.toString()],
            customer: { name: 'Repeat', phone: '+919876543210' },
            couponCode: 'FIRSTMATCH',
          } as any,
          'idem-user-limit-deny',
        ),
      ).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'COUPON_USER_LIMIT_REACHED' }),
      });

      // Case C: Eligible first-time user with huge flat discount cannot drop total below 100 paise
      const freshSetup = buildBookingService({ ...firstMatchCoupon }, 0);
      const validRes = await freshSetup.svc.createOnlineBooking(
        userId,
        {
          groundId: freshSetup.groundId.toString(),
          slotIds: [freshSetup.slotId.toString()],
          customer: { name: 'Fresh', phone: '+919876543210' },
          couponCode: 'FIRSTMATCH',
        } as any,
        'idem-floor-cap',
      );
      expect(validRes.totalPaise).toBeGreaterThanOrEqual(100);
      expect(freshSetup.couponModel.findOneAndUpdate).toHaveBeenCalled();
    });

    it('rejects negative/invalid CreateBookingDto addOns or over-sized fields via DTO validation', () => {
      const dto = plainToInstance(CreateBookingDto, {
        groundId: '65f000000000000000000001',
        slotIds: ['65f000000000000000000002'],
        customer: { name: 'Test', phone: '+919876543210' },
        addOns: [{ id: 'ball', pricePaise: -500, quantity: 999 }],
      });
      const errors = validateSync(dto, { whitelist: true, forbidNonWhitelisted: true });
      expect(errors.length).toBeGreaterThan(0);
    });
  });

  describe('2. Auth & Production Secret Hardening', () => {
    it('FirebaseAdminService refuses mock tokens in production even when ALLOW_MOCKS_IN_PROD=true', async () => {
      process.env.NODE_ENV = 'production';
      const cfg = new ConfigService({
        NODE_ENV: 'production',
        ALLOW_MOCKS_IN_PROD: 'true',
      });
      const fb = new FirebaseAdminService(cfg);
      await fb.onModuleInit();

      await expect(fb.verifyIdToken('mock_dev_admin_token')).rejects.toThrow(UnauthorizedException);
      await expect(fb.verifyIdToken('mock_token_+919876543210')).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('FirebaseAuthGuard blocks ?token= query parameter on normal REST routes', async () => {
      const reflector = new Reflector();
      vi.spyOn(reflector, 'getAllAndOverride').mockReturnValue(false);
      const cfg = new ConfigService({ NODE_ENV: 'production' });
      const fbAdmin: any = { verifyIdToken: vi.fn() };
      const guard = new FirebaseAuthGuard(reflector, fbAdmin, {} as any, {} as any, cfg);

      const ctx: any = {
        getHandler: () => ({}),
        getClass: () => ({}),
        switchToHttp: () => ({
          getRequest: () => ({
            path: '/v1/bookings',
            originalUrl: '/v1/bookings?token=stolen_jwt',
            headers: {},
            query: { token: 'stolen_jwt' },
          }),
        }),
      };

      await expect(guard.canActivate(ctx)).rejects.toThrow(UnauthorizedException);
      expect(fbAdmin.verifyIdToken).not.toHaveBeenCalled();
    });

    it('FirebaseAuthGuard refuses email account linking when email_verified is false', async () => {
      const reflector = new Reflector();
      vi.spyOn(reflector, 'getAllAndOverride').mockReturnValue(false);
      const cfg = new ConfigService({ NODE_ENV: 'production' });
      const fbAdmin: any = {
        verifyIdToken: vi.fn().mockResolvedValue({
          uid: 'attacker_uid',
          email: 'victim@turfhub.in',
          email_verified: false,
        }),
      };
      const userRepo: any = {
        findByFirebaseUid: vi.fn().mockResolvedValue(null),
        findByEmail: vi.fn().mockResolvedValue({
          id: new Types.ObjectId(),
          firebaseUid: 'victim_uid',
          email: 'victim@turfhub.in',
          status: 'ACTIVE',
          roles: ['PLAYER'],
        }),
      };
      const userCache: any = {
        get: vi.fn().mockResolvedValue(null),
        set: vi.fn(),
      };
      const guard = new FirebaseAuthGuard(reflector, fbAdmin, userRepo, userCache, cfg);

      const ctx: any = {
        getHandler: () => ({}),
        getClass: () => ({}),
        switchToHttp: () => ({
          getRequest: () => ({
            path: '/v1/me',
            originalUrl: '/v1/me',
            headers: { authorization: 'Bearer valid_fb_jwt' },
            query: {},
          }),
        }),
      };

      await expect(guard.canActivate(ctx)).rejects.toThrow(ForbiddenException);
    });

    it('BookingCheckinService throws in production if CHECKIN_SECRET is missing', () => {
      process.env.NODE_ENV = 'production';
      delete process.env.CHECKIN_SECRET;
      const cfg = new ConfigService({ NODE_ENV: 'production' });
      expect(() => new BookingCheckinService(cfg)).toThrow(/CHECKIN_SECRET/);
    });

    it('WhatsApp & LoomiFlow webhooks reject default/missing secrets', async () => {
      process.env.NODE_ENV = 'production';
      const waCfg = new ConfigService({ NODE_ENV: 'production' });
      const wa = new WhatsAppWebhookController(waCfg, {} as any);
      expect(() => wa.verifyWebhook('subscribe', 'turfhub_wa_verify_token', 'ch_123')).toThrow(
        ForbiddenException,
      );

      await expect(
        wa.handleWebhook({} as any, undefined, { rawBody: Buffer.from('{}') } as any),
      ).rejects.toThrow(ForbiddenException);

      process.env.NODE_ENV = 'production';
      const lfCfg = new ConfigService({ NODE_ENV: 'production' });
      const lf = new LoomiFlowWebhookController(lfCfg, {} as any, {} as any);
      await expect(
        lf.handleWebhook({} as any, 'any-sig', { rawBody: Buffer.from('{}') } as any),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('3. SNS SSRF & Signature, Upload Validation, Profile Takeover, ReDoS, Metrics', () => {
    it('SesWebhookController rejects untrusted SigningCertURL (SSRF defense) and forged SNS signatures', async () => {
      const ses = new SesWebhookController({} as any, new ConfigService({}));

      await expect(
        ses.handleSesWebhook({
          Type: 'SubscriptionConfirmation',
          MessageId: 'm1',
          TopicArn: 'arn:aws:sns:ap-south-1:123:ses',
          Token: 'tok',
          Message: 'msg',
          Timestamp: new Date().toISOString(),
          SignatureVersion: '1',
          Signature: Buffer.from('bad').toString('base64'),
          SigningCertURL: 'http://169.254.169.254/latest/meta-data/cert.pem',
          SubscribeURL: 'http://169.254.169.254/latest/meta-data/',
        }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('PresignedUploadDto blocks dangerous content types & extensions and StorageController locks bucket', async () => {
      const badSvg = plainToInstance(PresignedUploadDto, {
        filename: 'avatar.svg',
        contentType: 'image/svg+xml',
      });
      expect(validateSync(badSvg).length).toBeGreaterThan(0);

      const badExt = plainToInstance(PresignedUploadDto, {
        filename: 'payload.html',
        contentType: 'image/png',
      });
      expect(validateSync(badExt).length).toBeGreaterThan(0);

      const storageService: any = {
        getPresignedUploadUrl: vi.fn().mockResolvedValue('https://s3.example/presigned'),
        getPublicUrl: vi.fn().mockImplementation((b, k) => `https://cdn/${b}/${k}`),
      };
      const storageCtrl = new StorageController(
        storageService,
        new ConfigService({ S3_BUCKET_PUBLIC: 'turfhub-prod-uploads' }),
      );

      await storageCtrl.getPresignedUploadUrl(
        { user: { userId: 'usr_1' } },
        { filename: '../evil.png', contentType: 'image/png', bucket: 'secret-private-bucket' },
      );

      expect(storageService.getPresignedUploadUrl).toHaveBeenCalledWith(
        'turfhub-prod-uploads',
        expect.not.stringContaining('..'),
        'image/png',
        300,
      );
    });

    it('UsersService prevents unverified phone number hijacking via PATCH /me', async () => {
      const userRepo: any = {
        findById: vi.fn().mockResolvedValue({
          id: new Types.ObjectId(),
          phone: '+919876543210',
        }),
        updateProfile: vi.fn(),
      };
      const usersSvc = new UsersService(
        userRepo,
        { invalidate: vi.fn() } as any,
        {} as any,
        { logAction: vi.fn() } as any,
        {} as any,
        {} as any,
      );

      await expect(
        usersSvc.updateProfile('usr_1', { phone: '+919999999999' } as UpdateProfileDto),
      ).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'PHONE_CHANGE_REQUIRES_OTP' }),
      });
      expect(userRepo.updateProfile).not.toHaveBeenCalled();
    });

    it('escapeRegex neutralizes catastrophic backtracking (ReDoS) regex payloads', () => {
      const malicious = '^(a+)+$';
      const safe = escapeRegex(malicious);
      const regex = new RegExp(safe, 'i');
      expect(regex.test('aaaaaaaaaaaaaaaaaaaaaaaaaaa!')).toBe(false);
      expect(safe).toBe('\\^\\(a\\+\\)\\+\\$');
    });

    it('MetricsController blocks external internet scrapers in production unless authenticated', async () => {
      process.env.NODE_ENV = 'production';
      const metricsSvc: any = {
        getContentType: () => 'text/plain',
        getMetrics: vi.fn().mockResolvedValue('http_requests_total 1\n'),
      };
      const cfg = new ConfigService({
        NODE_ENV: 'production',
        METRICS_SCRAPE_TOKEN: 'super-secret-prom-token',
      });
      const ctrl = new MetricsController(metricsSvc, cfg);
      const res: any = { setHeader: vi.fn(), send: vi.fn() };

      await expect(
        ctrl.getMetrics({ ip: '203.0.113.42', socket: {} } as any, res, undefined),
      ).rejects.toThrow(ForbiddenException);

      await ctrl.getMetrics(
        { ip: '203.0.113.42', socket: {} } as any,
        res,
        'Bearer super-secret-prom-token',
      );
      expect(res.send).toHaveBeenCalledWith('http_requests_total 1\n');
    });
  });
});
