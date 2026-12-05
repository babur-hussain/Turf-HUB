import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest';
import mongoose from 'mongoose';
import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';
import {
  BookingStatus,
  RefundStatus,
  SlotStatus,
  DayType,
  SportType,
  VenueStatus,
  GroundStatus,
  RazorpayOnboardingStatus,
} from '@turfhub/shared';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { setupPaymentsTestContext } from './payments-test.helper';
import { CheckoutTokenService } from '../../src/modules/bookings/services/checkout-token.service';
import { BookingService } from '../../src/modules/bookings/services/booking.service';
import { BookingRepository } from '../../src/modules/bookings/repositories/booking.repository';
import { SlotRepository } from '../../src/modules/availability/repositories/slot.repository';
import { BookingQuoteService } from '../../src/modules/availability/services/booking-quote.service';
import { TenantReadinessService } from '../../src/modules/tenants/services/tenant-readiness.service';
import { BookingStateMachine } from '../../src/modules/bookings/services/booking-state-machine.service';
import { BookingCheckinService } from '../../src/modules/bookings/services/booking-checkin.service';
import { RazorpayService } from '../../src/modules/payments/razorpay/razorpay.service';
import { RazorpayPaymentGatewayService } from '../../src/modules/payments/services/razorpay-payment-gateway.service';
import { RazorpayWebhookController } from '../../src/modules/payments/webhooks/razorpay-webhook.controller';
import {
  WebhookEvent,
  WebhookEventSchema,
} from '../../src/modules/payments/schemas/webhook-event.schema';

describe('Payment Security, Crash-Recovery, Abandonment & Refund Resilience', () => {
  let ctx: Awaited<ReturnType<typeof setupPaymentsTestContext>>;
  let tenantId: mongoose.Types.ObjectId;
  let venueId: mongoose.Types.ObjectId;
  let groundId: mongoose.Types.ObjectId;
  let userId: mongoose.Types.ObjectId;

  beforeAll(async () => {
    ctx = await setupPaymentsTestContext();
  });

  afterAll(async () => {
    await ctx.connection.close();
  });

  beforeEach(async () => {
    tenantId = new mongoose.Types.ObjectId();
    venueId = new mongoose.Types.ObjectId();
    groundId = new mongoose.Types.ObjectId();
    userId = new mongoose.Types.ObjectId();

    await ctx.userModel.create({
      _id: userId,
      firebaseUid: `fb-hard-${userId}`,
      phone: `+9197${Math.floor(10000000 + Math.random() * 90000000)}`,
      name: 'Hardening Player',
      roles: ['PLAYER'],
    });

    await ctx.tenantModel.create({
      _id: tenantId,
      ownerUserId: userId,
      name: 'Fortress Turf',
      businessName: 'Fortress Turf Pvt Ltd',
      slug: `fortress-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      contactPhone: '+919876543210',
      contactEmail: 'owner@fortress.in',
      address: { city: 'Bengaluru', state: 'Karnataka' },
      agreement: { version: '1.0', acceptedAt: new Date(), acceptedByUserId: userId },
      status: 'ACTIVE',
      isKycVerified: true,
      commissionBps: 250,
      razorpay: {
        linkedAccountId: `acc_fortress_${Math.random().toString(36).substring(2, 9)}`,
        onboardingStatus: RazorpayOnboardingStatus.ACTIVATED,
      },
    });

    await ctx.venueModel.create({
      _id: venueId,
      tenantId,
      name: '<script>alert("xss")</script> Arena',
      slug: `fortress-venue-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      contact: '+919876543210',
      address: {
        line1: '1 Security Blvd',
        city: 'Bengaluru',
        state: 'Karnataka',
        pincode: '560001',
      },
      location: { type: 'Point', coordinates: [77.5946, 12.9716] },
      sports: [SportType.FOOTBALL],
      timezone: 'Asia/Kolkata',
      status: VenueStatus.LIVE,
      cancellationPolicy: {
        tiers: [{ hoursBeforeStart: 12, refundPercent: 100 }],
      },
    });

    await ctx.groundModel.create({
      _id: groundId,
      tenantId,
      venueId,
      name: 'Pitch 1',
      sport: SportType.FOOTBALL,
      sizeLabel: '5-a-side',
      surface: 'FIFA Pro',
      slotDurationMinutes: 60,
      bookingCutoffMinutes: 0,
      status: GroundStatus.ACTIVE,
    });

    await ctx.pricingRuleModel.create({
      tenantId,
      groundId,
      name: 'Base Rate',
      dayTypes: [DayType.WEEKDAY, DayType.WEEKEND],
      startTime: '00:00',
      endTime: '23:59',
      pricePaise: 200000,
      effectiveFrom: new Date('2020-01-01'),
    });
  });

  async function createSlot(hoursFromNow = 24) {
    const slotId = new mongoose.Types.ObjectId();
    const startTime = new Date(Date.now() + hoursFromNow * 3600 * 1000);
    const endTime = new Date(startTime.getTime() + 3600 * 1000);
    await ctx.slotModel.create({
      _id: slotId,
      tenantId,
      groundId,
      venueId,
      date: startTime.toISOString().split('T')[0],
      startTime,
      endTime,
      pricePaise: 200000,
      status: SlotStatus.AVAILABLE,
    });
    return slotId;
  }

  it('1. Rejects pay_mock_* and tampered signatures/tokens in Razorpay live/test mode', async () => {
    const prevRzpMode = process.env.RAZORPAY_MODE;
    const prevEnv = process.env.PAYMENTS_MODE;
    process.env.RAZORPAY_MODE = 'live';
    process.env.PAYMENTS_MODE = 'razorpay';

    const liveMap: Record<string, any> = {
      RAZORPAY_MODE: 'live',
      PAYMENTS_MODE: 'razorpay',
      PAYMENTS_ENABLED: true,
      RAZORPAY_KEY_ID: 'rzp_live_key',
      RAZORPAY_KEY_SECRET: 'super_secret_key_for_hmac_tests',
      CHECKOUT_TOKEN_SECRET: 'checkout_token_secret_at_least_16_chars',
    };
    const liveConfig = { get: (k: string) => liveMap[k] } as unknown as ConfigService;

    try {
      const liveRazorpay = new RazorpayService(liveConfig);
      await expect(liveRazorpay.fetchPayment('pay_mock_123456')).rejects.toThrow(
        ForbiddenException,
      );

      const tokenSvc = new CheckoutTokenService(liveConfig);
      const bookingId = new mongoose.Types.ObjectId().toString();
      const token = tokenSvc.signToken({
        bookingId,
        userId: userId.toString(),
        orderId: 'order_live_1',
      });

      expect(() => tokenSvc.verifyToken(token, bookingId)).not.toThrow();
      expect(() => tokenSvc.verifyToken(token, 'other_booking_id')).toThrow(UnauthorizedException);
      expect(() => tokenSvc.verifyToken(`${token}tamper`, bookingId)).toThrow(
        UnauthorizedException,
      );

      // Build live BookingService checking HMAC signature rejection
      const liveGateway = new RazorpayPaymentGatewayService(liveRazorpay, liveConfig);
      const liveSlotRepo = new SlotRepository(
        ctx.slotModel as any,
        ctx.groundModel as any,
        ctx.venueModel as any,
      );
      const liveBookingRepo = new BookingRepository(ctx.bookingModel as any);
      const liveReadiness = new TenantReadinessService(ctx.tenantModel as any);
      const liveQuote = new BookingQuoteService(
        ctx.slotModel as any,
        ctx.groundModel as any,
        ctx.venueModel as any,
        ctx.tenantModel as any,
        ctx.pricingRuleModel as any,
        liveReadiness,
      );
      const liveStateMachine = new BookingStateMachine(new EventEmitter2());
      const liveCheckin = new BookingCheckinService(liveConfig);

      const liveBookingService = new BookingService(
        ctx.bookingModel as any,
        ctx.slotModel as any,
        ctx.groundModel as any,
        ctx.venueModel as any,
        ctx.userModel as any,
        ctx.paymentModel as any,
        ctx.refundModel as any,
        liveBookingRepo,
        liveSlotRepo,
        liveQuote,
        liveStateMachine,
        liveCheckin,
        liveGateway,
        liveGateway,
        ctx.connection as any,
        ctx.refundSagaService,
        ctx.paymentCaptureService,
        undefined,
        undefined,
        tokenSvc,
      );

      const slotId = await createSlot();
      const orderId = `order_live_${Date.now()}`;
      vi.spyOn(liveRazorpay, 'createOrder').mockResolvedValueOnce({
        orderId,
        amountPaise: 200000,
        currency: 'INR',
        status: 'created',
        keyId: 'rzp_live_key',
      });

      const bookingRes = await liveBookingService.createOnlineBooking(
        userId.toString(),
        { groundId: groundId.toString(), slotIds: [slotId.toString()] },
        `live_idem_${Date.now()}`,
      );

      // Attacker tries pay_mock_ bypass
      await expect(
        liveBookingService.syncBookingPayment(userId.toString(), bookingRes.bookingId, {
          paymentId: 'pay_mock_free_ticket',
          orderId: bookingRes.gatewayOrderId,
          signature: 'fake',
        }),
      ).rejects.toThrow(ForbiddenException);

      // Attacker tries invalid Razorpay signature
      await expect(
        liveBookingService.syncBookingPayment(userId.toString(), bookingRes.bookingId, {
          paymentId: 'pay_live_realid_123',
          orderId: bookingRes.gatewayOrderId,
          signature: 'invalid_hmac_signature',
        }),
      ).rejects.toThrow(ForbiddenException);

      // Hosted checkout HTML escapes XSS, strips sandbox button, and sanitizes open redirect
      const html = await liveBookingService.getCheckoutPageHtml(
        bookingRes.bookingId,
        'https://evil.example/steal',
        bookingRes.checkoutToken,
      );
      expect(html).not.toContain('<script>alert("xss")</script>');
      expect(html).not.toContain('payTestSandbox');
      expect(html).not.toContain('https://evil.example/steal');
      expect(html).toContain('&lt;script&gt;');

      // Correct HMAC signature passes verification
      const validSig = crypto
        .createHmac('sha256', 'super_secret_key_for_hmac_tests')
        .update(`${bookingRes.gatewayOrderId}|pay_real_123`)
        .digest('hex');
      expect(
        liveRazorpay.verifyPaymentSignature(bookingRes.gatewayOrderId, 'pay_real_123', validSig),
      ).toBe(true);
    } finally {
      process.env.RAZORPAY_MODE = prevRzpMode || 'mock';
      process.env.PAYMENTS_MODE = prevEnv || 'mock';
    }
  });

  it('2. Keeps hold active on payment.failed attempt 1 and confirms on retry attempt 2', async () => {
    const slotId = await createSlot();
    const bookingRes = await ctx.bookingService.createOnlineBooking(
      userId.toString(),
      { groundId: groundId.toString(), slotIds: [slotId.toString()] },
      `retry_idem_${Date.now()}`,
    );

    // Attempt 1 fails on UPI
    await ctx.webhookProcessor.processEvent({
      entity: 'event',
      contains: ['payment'],
      event: 'payment.failed',
      created_at: Date.now(),
      payload: {
        payment: {
          entity: {
            id: `pay_fail_${Date.now()}`,
            order_id: bookingRes.gatewayOrderId,
            amount: 200000,
            currency: 'INR',
            status: 'failed',
            method: 'upi',
            error_code: 'BAD_REQUEST_ERROR',
            error_description: 'UPI PIN incorrect',
          },
        },
      },
    });

    const afterFailBooking = await ctx.bookingModel.findById(bookingRes.bookingId, null, {
      bypassTenantGuard: true,
    });
    const afterFailSlot = await ctx.slotModel.findById(slotId, null, { bypassTenantGuard: true });
    expect(afterFailBooking?.status).toBe(BookingStatus.PENDING_PAYMENT);
    expect(afterFailSlot?.status).toBe(SlotStatus.HELD);

    // Attempt 2 succeeds with Card on the same order
    const pay2 = `pay_ok_${Date.now()}`;
    ctx.mockGateway.setMockPayment(pay2, {
      paymentId: pay2,
      orderId: bookingRes.gatewayOrderId,
      amountPaise: 200000,
      currency: 'INR',
      status: 'captured',
      method: 'card',
      capturedAt: new Date(),
    });

    await ctx.webhookProcessor.processEvent({
      entity: 'event',
      contains: ['payment'],
      event: 'payment.captured',
      created_at: Date.now(),
      payload: {
        payment: {
          entity: {
            id: pay2,
            order_id: bookingRes.gatewayOrderId,
            amount: 200000,
            currency: 'INR',
            status: 'captured',
            method: 'card',
          },
        },
      },
    });

    const confirmed = await ctx.bookingModel.findById(bookingRes.bookingId, null, {
      bypassTenantGuard: true,
    });
    expect(confirmed?.status).toBe(BookingStatus.CONFIRMED);
  });

  it('3. cancelPendingBooking checks gateway first: confirms if captured, otherwise releases hold', async () => {
    // 3a. Normal user cancel with no payment captured -> CANCELLED + AVAILABLE
    const slot1 = await createSlot();
    const b1 = await ctx.bookingService.createOnlineBooking(
      userId.toString(),
      { groundId: groundId.toString(), slotIds: [slot1.toString()] },
      `cancel_p1_${Date.now()}`,
    );

    const res1 = await ctx.bookingService.cancelPendingBooking(userId.toString(), b1.bookingId);
    expect(res1.outcome).toBe('CANCELLED');
    const slot1After = await ctx.slotModel.findById(slot1, null, { bypassTenantGuard: true });
    expect(slot1After?.status).toBe(SlotStatus.AVAILABLE);

    // 3b. User clicks cancel right after bank actually captured -> confirms instead of releasing!
    const slot2 = await createSlot();
    const b2 = await ctx.bookingService.createOnlineBooking(
      userId.toString(),
      { groundId: groundId.toString(), slotIds: [slot2.toString()] },
      `cancel_p2_${Date.now()}`,
    );
    const capturedPay = `pay_race_${Date.now()}`;
    ctx.mockGateway.setMockPayment(capturedPay, {
      paymentId: capturedPay,
      orderId: b2.gatewayOrderId,
      amountPaise: 200000,
      currency: 'INR',
      status: 'captured',
      method: 'upi',
      capturedAt: new Date(),
    });

    const res2 = await ctx.bookingService.cancelPendingBooking(userId.toString(), b2.bookingId);
    expect(res2.outcome).toBe('ALREADY_CONFIRMED');
    expect(res2.status).toBe(BookingStatus.CONFIRMED);
  });

  it('4. Recovers DB-crashed payment via crash-safe webhook retries & fetchOrderPayments reconciler', async () => {
    const slotId = await createSlot();
    const b = await ctx.bookingService.createOnlineBooking(
      userId.toString(),
      { groundId: groundId.toString(), slotIds: [slotId.toString()] },
      `crash_rec_${Date.now()}`,
    );

    // 4a. Webhook controller crash-safety: fails first attempt -> allows retry -> drops third replay
    const webhookEventModel =
      mongoose.models[WebhookEvent.name] || mongoose.model(WebhookEvent.name, WebhookEventSchema);
    await webhookEventModel.createIndexes();
    const controller = new RazorpayWebhookController(
      ctx.razorpayService,
      ctx.webhookProcessor,
      webhookEventModel as any,
    );

    const eventId = `evt_crash_${Date.now()}`;
    const payId = `pay_crash_${Date.now()}`;
    ctx.mockGateway.setMockPayment(payId, {
      paymentId: payId,
      orderId: b.gatewayOrderId,
      amountPaise: 200000,
      currency: 'INR',
      status: 'captured',
      method: 'upi',
      capturedAt: new Date(),
    });

    const spyProc = vi
      .spyOn(ctx.webhookProcessor, 'processEvent')
      .mockRejectedValueOnce(new Error('Simulated DB crash mid-webhook'));

    await expect(
      controller.handleRazorpayWebhook(
        {
          body: {
            id: eventId,
            event: 'payment.captured',
            created_at: Date.now(),
            payload: { payment: { entity: { id: payId, order_id: b.gatewayOrderId } } },
          },
        } as any,
        'sig',
      ),
    ).rejects.toThrow('Simulated DB crash mid-webhook');

    spyProc.mockRestore();

    // Retry with SAME eventId succeeds (not falsely dropped as already_processed!)
    const retryRes = await controller.handleRazorpayWebhook(
      {
        body: {
          id: eventId,
          event: 'payment.captured',
          created_at: Date.now(),
          payload: { payment: { entity: { id: payId, order_id: b.gatewayOrderId } } },
        },
      } as any,
      'sig',
    );
    expect(retryRes.received).toBe(true);

    // Replay after success IS deduplicated
    const replayRes = await controller.handleRazorpayWebhook(
      {
        body: {
          id: eventId,
          event: 'payment.captured',
          created_at: Date.now(),
          payload: { payment: { entity: { id: payId, order_id: b.gatewayOrderId } } },
        },
      } as any,
      'sig',
    );
    expect(replayRes.status).toBe('already_processed');

    // 4b. Reconciler recovery when DB crashed before writing gatewayPaymentId (CREATED + no paymentId)
    const slot2 = await createSlot();
    const b2 = await ctx.bookingService.createOnlineBooking(
      userId.toString(),
      { groundId: groundId.toString(), slotIds: [slot2.toString()] },
      `recon_crash_${Date.now()}`,
    );
    // Expire the booking locally while Razorpay holds a captured payment with missing local paymentId
    await ctx.bookingModel.updateOne(
      { _id: new mongoose.Types.ObjectId(b2.bookingId) },
      { $set: { status: BookingStatus.EXPIRED } },
      { bypassTenantGuard: true } as any,
    );
    await ctx.slotModel.updateOne(
      { _id: slot2 },
      { $set: { status: SlotStatus.AVAILABLE }, $unset: { heldByUserId: '', heldUntil: '' } },
      { bypassTenantGuard: true } as any,
    );

    const payCrash2 = `pay_lost_${Date.now()}`;
    ctx.mockGateway.setMockPayment(payCrash2, {
      paymentId: payCrash2,
      orderId: b2.gatewayOrderId,
      amountPaise: 200000,
      currency: 'INR',
      status: 'captured',
      method: 'upi',
      capturedAt: new Date(),
    });

    const recRun = await ctx.reconciliationService.runMissedWebhookRecovery();
    expect(recRun.matchedCount).toBeGreaterThanOrEqual(1);

    const recoveredBooking = await ctx.bookingModel.findById(b2.bookingId, null, {
      bypassTenantGuard: true,
    });
    expect(recoveredBooking?.status).toBe(BookingStatus.CONFIRMED);
  });

  it('5. Persists pending refund cleanly if gateway fails during cancel, then recovers via worker', async () => {
    const slotId = await createSlot(36);
    const b = await ctx.bookingService.createOnlineBooking(
      userId.toString(),
      { groundId: groundId.toString(), slotIds: [slotId.toString()] },
      `refund_res_${Date.now()}`,
    );

    const payId = `pay_ref_res_${Date.now()}`;
    ctx.mockGateway.setMockPayment(payId, {
      paymentId: payId,
      orderId: b.gatewayOrderId,
      amountPaise: 200000,
      currency: 'INR',
      status: 'captured',
      method: 'upi',
      capturedAt: new Date(),
    });
    await ctx.paymentCaptureService.processPaymentCaptured({
      paymentId: payId,
      orderId: b.gatewayOrderId,
    });

    // Simulate gateway timeout when player cancels
    const refundSpy = vi
      .spyOn(ctx.mockGateway, 'createRefund')
      .mockRejectedValueOnce(new Error('Razorpay 504 Gateway Timeout'));

    const cancelRes = await ctx.bookingService.cancelPlayerBooking(userId.toString(), b.bookingId, {
      expectedRefundPaise: 200000,
      reason: 'Player cancelled during gateway outage',
    });

    expect(cancelRes.status).toBe(BookingStatus.CANCELLED);
    expect(cancelRes.refundId).toBeDefined();

    refundSpy.mockRestore();

    // Verify refund is queued as FAILED/PENDING and automatically succeeds via retry worker!
    const retryStats = await ctx.refundSagaService.retryPendingAndBlockedRefunds();
    expect(retryStats.succeeded).toBeGreaterThanOrEqual(1);

    const finalRefund = await ctx.refundModel.findById(cancelRes.refundId, null, {
      bypassTenantGuard: true,
    });
    expect(finalRefund?.status).toBe(RefundStatus.PROCESSED);
    expect(finalRefund?.gatewayRefundId).toBeDefined();

    const inv = await ctx.ledgerService.verifyBookingInvariant(b.bookingId);
    expect(inv.balanced).toBe(true);
  });
});
