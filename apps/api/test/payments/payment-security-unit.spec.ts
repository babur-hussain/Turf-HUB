import { describe, it, expect, vi } from 'vitest';
import { BadRequestException, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Types } from 'mongoose';
import * as crypto from 'crypto';
import { BookingStatus, PaymentStatus, RefundStatus } from '@turfhub/shared';
import { CheckoutTokenService } from '../../src/modules/bookings/services/checkout-token.service';
import { BookingStateMachine } from '../../src/modules/bookings/services/booking-state-machine.service';
import { RazorpayService } from '../../src/modules/payments/razorpay/razorpay.service';
import { RazorpayWebhookController } from '../../src/modules/payments/webhooks/razorpay-webhook.controller';
import { ReconciliationService } from '../../src/modules/payments/services/reconciliation.service';
import { BookingService } from '../../src/modules/bookings/services/booking.service';

describe('Payment Security, State Recovery & Webhook Resilience (Unit)', () => {
  it('CheckoutTokenService: binds token to bookingId and rejects tampering/wrong booking', () => {
    const cfg = new ConfigService({ CHECKOUT_TOKEN_SECRET: '0123456789abcdef_secret' });
    const svc = new CheckoutTokenService(cfg);
    const bookingId = new Types.ObjectId().toString();
    const token = svc.signToken({
      bookingId,
      userId: 'usr_1',
      orderId: 'order_123',
    });

    const verified = svc.verifyToken(token, bookingId);
    expect(verified.orderId).toBe('order_123');
    expect(() => svc.verifyToken(token, 'other_id')).toThrow(UnauthorizedException);
    expect(() => svc.verifyToken(`${token}x`, bookingId)).toThrow(UnauthorizedException);
    expect(() => svc.verifyToken(undefined, bookingId)).toThrow(UnauthorizedException);
  });

  it('RazorpayService: forbids pay_mock_* in live mode and verifies HMAC payment signatures', async () => {
    const liveMap: Record<string, any> = {
      RAZORPAY_MODE: 'live',
      RAZORPAY_KEY_ID: 'rzp_live_123',
      RAZORPAY_KEY_SECRET: 'rzp_live_secret_abcdef',
    };
    const cfg = { get: (k: string) => liveMap[k] } as unknown as ConfigService;
    const rzp = new RazorpayService(cfg);
    await expect(rzp.fetchPayment('pay_mock_evil')).rejects.toThrow(ForbiddenException);

    const validSig = crypto
      .createHmac('sha256', 'rzp_live_secret_abcdef')
      .update('order_1|pay_1')
      .digest('hex');
    expect(rzp.verifyPaymentSignature('order_1', 'pay_1', validSig)).toBe(true);
    expect(rzp.verifyPaymentSignature('order_1', 'pay_1', 'wrong_sig')).toBe(false);
  });

  it('BookingStateMachine: allows CANCELLED -> CONFIRMED only for SYSTEM PAYMENT_CAPTURE_RECOVERY', () => {
    const sm = new BookingStateMachine(new EventEmitter2());
    const base = () =>
      ({
        _id: new Types.ObjectId(),
        bookingCode: 'TH-REC01',
        tenantId: new Types.ObjectId(),
        userId: new Types.ObjectId(),
        groundId: new Types.ObjectId(),
        status: BookingStatus.CANCELLED,
        statusHistory: [],
        pricing: { totalPaise: 100000 },
      }) as any;

    expect(() => sm.transition(base(), BookingStatus.CONFIRMED, { role: 'ADMIN' })).toThrow(
      BadRequestException,
    );
    expect(() =>
      sm.transition(base(), BookingStatus.CONFIRMED, { role: 'SYSTEM' }, 'Normal confirmation'),
    ).toThrow(BadRequestException);

    const recoverable = base();
    sm.transition(
      recoverable,
      BookingStatus.CONFIRMED,
      { role: 'SYSTEM' },
      'PAYMENT_CAPTURE_RECOVERY: captured after cancel',
    );
    expect(recoverable.status).toBe(BookingStatus.CONFIRMED);
  });

  it('RazorpayWebhookController: reclaims FAILED webhook deliveries instead of dropping retries', async () => {
    const store = new Map<string, any>();
    const webhookEventModel: any = {
      create: vi.fn(async (doc: any) => {
        if (store.has(doc.gatewayEventId)) {
          const err: any = new Error('dup');
          err.code = 11000;
          throw err;
        }
        store.set(doc.gatewayEventId, { ...doc });
      }),
      findOne: vi.fn(async ({ gatewayEventId }: any) => store.get(gatewayEventId) || null),
      findOneAndUpdate: vi.fn(async ({ gatewayEventId, status }: any, update: any) => {
        const cur = store.get(gatewayEventId);
        if (!cur || (status?.$ne && cur.status === status.$ne)) return null;
        Object.assign(cur, update.$set);
        cur.attempts = (cur.attempts || 1) + (update.$inc?.attempts || 0);
        return cur;
      }),
      updateOne: vi.fn(async ({ gatewayEventId }: any, update: any) => {
        const cur = store.get(gatewayEventId);
        if (cur && update.$set) Object.assign(cur, update.$set);
      }),
    };

    const razorpayService: any = { getMode: () => 'mock', verifyWebhookSignature: () => true };
    const processor: any = {
      processEvent: vi
        .fn()
        .mockRejectedValueOnce(new Error('DB transient error'))
        .mockResolvedValueOnce(undefined),
    };

    const controller = new RazorpayWebhookController(razorpayService, processor, webhookEventModel);
    const req: any = {
      body: { id: 'evt_1', event: 'payment.captured', created_at: Date.now(), payload: {} },
    };

    // 1st delivery throws mid-process -> stored as FAILED
    await expect(controller.handleRazorpayWebhook(req, 'sig')).rejects.toThrow(
      'DB transient error',
    );
    expect(store.get('evt_1').status).toBe('FAILED');

    // 2nd delivery reclaims FAILED lock and succeeds -> stored as PROCESSED
    const retryRes = await controller.handleRazorpayWebhook(req, 'sig');
    expect(retryRes).toEqual({ received: true, eventId: 'evt_1' });
    expect(store.get('evt_1').status).toBe('PROCESSED');

    // 3rd delivery is deduplicated cleanly
    const dupRes = await controller.handleRazorpayWebhook(req, 'sig');
    expect(dupRes).toEqual({ status: 'already_processed', eventId: 'evt_1' });
  });

  it('ReconciliationService: uses fetchOrderPayments(orderId) when gatewayPaymentId is missing', async () => {
    const paymentDocs = [
      {
        _id: new Types.ObjectId(),
        gatewayOrderId: 'order_lost_1',
        gatewayPaymentId: undefined,
        status: PaymentStatus.CREATED,
      },
      {
        _id: new Types.ObjectId(),
        gatewayOrderId: 'order_failed_then_retried',
        gatewayPaymentId: undefined,
        status: PaymentStatus.FAILED,
      },
    ];

    const runModel: any = vi.fn().mockImplementation((doc: any) => ({
      ...doc,
      save: vi.fn().mockResolvedValue(doc),
    }));
    const paymentModel: any = { find: vi.fn().mockResolvedValue(paymentDocs) };
    const bookingModel: any = {};
    const gateway: any = {
      fetchPayment: vi.fn(),
      fetchOrderPayments: vi.fn(async (orderId: string) => [
        {
          paymentId: `pay_rec_${orderId}`,
          orderId,
          amountPaise: 200000,
          currency: 'INR',
          status: 'captured',
        },
      ]),
    };
    const captureSvc: any = {
      processPaymentCaptured: vi.fn().mockResolvedValue({ success: true }),
    };
    const ledgerSvc: any = {};

    const recon = new ReconciliationService(
      runModel,
      paymentModel,
      bookingModel,
      gateway,
      captureSvc,
      ledgerSvc,
    );

    const run = await recon.runMissedWebhookRecovery();
    expect(gateway.fetchPayment).not.toHaveBeenCalled();
    expect(gateway.fetchOrderPayments).toHaveBeenCalledTimes(2);
    expect(captureSvc.processPaymentCaptured).toHaveBeenCalledTimes(2);
    expect(run.matchedCount).toBe(2);
  });

  it('BookingService: rejects pay_mock_* in live mode, verifies signature, and strips XSS/sandbox HTML', async () => {
    const prevPayMode = process.env.PAYMENTS_MODE;
    process.env.PAYMENTS_MODE = 'razorpay';
    try {
      const cfg = new ConfigService({ CHECKOUT_TOKEN_SECRET: '0123456789abcdef_secret' });
      const tokenSvc = new CheckoutTokenService(cfg);
      const bookingId = new Types.ObjectId().toString();
      const userId = new Types.ObjectId().toString();
      const orderId = 'order_prod_99';

      const bookingDoc: any = {
        _id: new Types.ObjectId(bookingId),
        userId: new Types.ObjectId(userId),
        groundId: new Types.ObjectId(),
        paymentId: new Types.ObjectId(),
        bookingCode: 'TH-SEC01',
        status: BookingStatus.PENDING_PAYMENT,
        startTime: new Date(Date.now() + 3600000),
        endTime: new Date(Date.now() + 7200000),
        holdExpiresAt: new Date(Date.now() + 600000),
        pricing: { totalPaise: 150000, subtotalPaise: 150000 },
        customer: { name: '<b>Alice</b>', phone: '+919999999999' },
      };
      const paymentDoc: any = {
        _id: bookingDoc.paymentId,
        gatewayOrderId: orderId,
        status: PaymentStatus.CREATED,
      };

      const bookingModel: any = { findById: vi.fn().mockResolvedValue(bookingDoc) };
      const paymentModel: any = { findById: vi.fn().mockResolvedValue(paymentDoc) };
      const groundModel: any = {
        findById: vi
          .fn()
          .mockResolvedValue({ venueId: new Types.ObjectId(), name: 'Pitch <img src=x>' }),
      };
      const venueModel: any = {
        findById: vi.fn().mockResolvedValue({ name: '<script>evil()</script>Turf' }),
      };

      const gateway: any = {
        getMode: () => 'live',
        getKeyId: () => 'rzp_live_key',
        verifyPaymentSignature: vi.fn(() => false),
      };

      const bookingService = new BookingService(
        bookingModel,
        {} as any,
        groundModel,
        venueModel,
        {} as any,
        paymentModel,
        { findOne: vi.fn() } as any,
        {} as any,
        {} as any,
        {} as any,
        new BookingStateMachine(new EventEmitter2()),
        {} as any,
        gateway,
        gateway,
        {} as any,
        undefined,
        { processPaymentCaptured: vi.fn() } as any,
        undefined,
        undefined,
        tokenSvc,
      );

      await expect(
        bookingService.syncBookingPayment(userId, bookingId, {
          paymentId: 'pay_mock_free',
          orderId,
          signature: 'sig',
        }),
      ).rejects.toThrow(ForbiddenException);

      await expect(
        bookingService.syncBookingPayment(userId, bookingId, {
          paymentId: 'pay_live_1',
          orderId,
          signature: 'forged_sig',
        }),
      ).rejects.toThrow(ForbiddenException);

      await expect(
        bookingService.syncPublicBookingPayment(bookingId, {
          paymentId: 'pay_live_1',
          orderId,
          signature: 'forged_sig',
          checkoutToken: 'tampered',
        }),
      ).rejects.toThrow(UnauthorizedException);

      const validToken = tokenSvc.signToken({ bookingId, userId, orderId });
      const html = await bookingService.getCheckoutPageHtml(
        bookingId,
        'https://phishing.bad/steal',
        validToken,
      );
      expect(html).not.toContain('payTestSandbox');
      expect(html).not.toContain('<script>evil()</script>');
      expect(html).not.toContain('phishing.bad');
      expect(html).toContain('&lt;script&gt;evil()&lt;/script&gt;Turf');
      expect(RefundStatus.BLOCKED_REVERSAL).toBe('BLOCKED_REVERSAL');
    } finally {
      if (prevPayMode === undefined) delete process.env.PAYMENTS_MODE;
      else process.env.PAYMENTS_MODE = prevPayMode;
    }
  });
});
