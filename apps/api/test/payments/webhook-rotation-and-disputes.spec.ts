import crypto from 'crypto';
import mongoose from 'mongoose';
import { BookingStatus, PaymentStatus } from '@turfhub/shared';
import { setupPaymentsTestContext } from './payments-test.helper';
import { runInTenantContext } from '../../src/common/tenant/tenant-context';

describe('Webhook Rotation and Disputes Integration Tests', () => {
  let ctx: Awaited<ReturnType<typeof setupPaymentsTestContext>>;

  beforeAll(async () => {
    ctx = await setupPaymentsTestContext({
      RAZORPAY_WEBHOOK_SECRET: 'primary_secret_key_123',
      RAZORPAY_WEBHOOK_SECRET_PREVIOUS: 'previous_secret_key_456',
    });
  });

  afterAll(async () => {
    await ctx.connection.close();
  });

  describe('Zero-Downtime Dual Webhook Secret Rotation', () => {
    const rawPayload = JSON.stringify({
      entity: 'event',
      account_id: 'acc_test_123',
      event: 'payment.captured',
      contains: ['payment'],
      payload: {
        payment: {
          entity: {
            id: 'pay_rot_test_1',
            amount: 100000,
            currency: 'INR',
            status: 'captured',
          },
        },
      },
    });

    it('should verify signature signed with primary secret', () => {
      const primarySig = crypto
        .createHmac('sha256', 'primary_secret_key_123')
        .update(rawPayload)
        .digest('hex');

      const isValid = ctx.razorpayService.verifyWebhookSignature(rawPayload, primarySig);
      expect(isValid).toBe(true);
    });

    it('should verify signature signed with previous secret during rotation window', () => {
      const previousSig = crypto
        .createHmac('sha256', 'previous_secret_key_456')
        .update(rawPayload)
        .digest('hex');

      const isValid = ctx.razorpayService.verifyWebhookSignature(rawPayload, previousSig);
      expect(isValid).toBe(true);
    });

    it('should reject signature signed with an unknown or expired secret', () => {
      const badSig = crypto
        .createHmac('sha256', 'completely_wrong_secret')
        .update(rawPayload)
        .digest('hex');

      const isValid = ctx.razorpayService.verifyWebhookSignature(rawPayload, badSig);
      expect(isValid).toBe(false);
    });

    it('should reject when signature is missing or empty', () => {
      expect(ctx.razorpayService.verifyWebhookSignature(rawPayload, '')).toBe(false);
    });
  });

  describe('Dispute Lifecycle via Webhooks', () => {
    let tenantId: mongoose.Types.ObjectId;
    let bookingId: mongoose.Types.ObjectId;
    let paymentId: mongoose.Types.ObjectId;
    let rzpPaymentId: string;

    beforeEach(async () => {
      tenantId = new mongoose.Types.ObjectId();
      bookingId = new mongoose.Types.ObjectId();
      paymentId = new mongoose.Types.ObjectId();
      rzpPaymentId = `pay_disp_${Math.random().toString(36).substring(2, 10)}`;

      await runInTenantContext({ tenantId: tenantId.toString() }, async () => {
        await ctx.bookingModel.create({
          _id: bookingId,
          tenantId,
          venueId: new mongoose.Types.ObjectId(),
          groundId: new mongoose.Types.ObjectId(),
          userId: new mongoose.Types.ObjectId(),
          customer: {
            name: 'Test Player',
            phone: '+919876543210',
          },
          idempotencyKey: `idemp_${bookingId}`,
          bookingCode: `TH-D-${Date.now().toString(36).toUpperCase()}-${Math.floor(Math.random() * 10000)}`,
          status: BookingStatus.CONFIRMED,
          pricing: {
            subtotalPaise: 200000,
            discountPaise: 0,
            totalPaise: 200000,
            platformFeePaise: 5000,
            gatewayFeePaise: 4720,
            ownerAmountPaise: 190280,
            commissionBpsApplied: 250,
          },
          startTime: new Date('2026-12-01T10:00:00Z'),
          endTime: new Date('2026-12-01T11:00:00Z'),
          createdAt: new Date(),
        });

        await ctx.paymentModel.create({
          _id: paymentId,
          tenantId,
          bookingId,
          userId: new mongoose.Types.ObjectId(),
          gatewayOrderId: `order_disp_${bookingId}`,
          gatewayPaymentId: rzpPaymentId,
          amountPaise: 200000,
          currency: 'INR',
          status: PaymentStatus.CAPTURED,
          paidAt: new Date(),
        });
      });
    });

    it('should flag booking as disputed and reviewable on payment.dispute.created, and post dispute hold ledger entries', async () => {
      const eventPayload = {
        entity: 'event',
        account_id: 'acc_main',
        event: 'payment.dispute.created',
        contains: ['dispute'],
        payload: {
          dispute: {
            entity: {
              id: 'disp_1001',
              payment_id: rzpPaymentId,
              amount: 200000,
              currency: 'INR',
              reason_code: 'fraudulent',
              status: 'under_review',
            },
          },
        },
      };

      await ctx.webhookProcessor.processEvent(eventPayload as any);

      await runInTenantContext({ tenantId: tenantId.toString() }, async () => {
        // Verify booking status flags
        const updatedBooking = await ctx.bookingModel.findOne({ _id: bookingId, tenantId });
        expect(updatedBooking?.disputed).toBe(true);
        expect(updatedBooking?.transferReview).toBe(true);

        // Verify double-entry ledger entries for dispute hold
        const ledgerEntries = await ctx.ledgerModel.find({ bookingId, tenantId });
        expect(ledgerEntries.length).toBeGreaterThanOrEqual(2);
        const debits = ledgerEntries.reduce((s, e) => s + e.debitPaise, 0);
        const credits = ledgerEntries.reduce((s, e) => s + e.creditPaise, 0);
        expect(debits).toBe(credits);
      });
    });

    it('should release dispute hold on payment.dispute.won and unflag dispute', async () => {
      // First create dispute
      await ctx.webhookProcessor.processEvent({
        entity: 'event',
        account_id: 'acc_main',
        event: 'payment.dispute.created',
        contains: ['dispute'],
        payload: {
          dispute: {
            entity: {
              id: 'disp_1002',
              payment_id: rzpPaymentId,
              amount: 200000,
              currency: 'INR',
              status: 'under_review',
            },
          },
        },
      } as any);

      // Then merchant wins dispute
      await ctx.webhookProcessor.processEvent({
        entity: 'event',
        account_id: 'acc_main',
        event: 'payment.dispute.won',
        contains: ['dispute'],
        payload: {
          dispute: {
            entity: {
              id: 'disp_1002',
              payment_id: rzpPaymentId,
              amount: 200000,
              currency: 'INR',
              status: 'won',
            },
          },
        },
      } as any);

      await runInTenantContext({ tenantId: tenantId.toString() }, async () => {
        const updatedBooking = await ctx.bookingModel.findOne({ _id: bookingId, tenantId });
        expect(updatedBooking?.disputed).toBe(false);

        // Verify ledger balance invariant
        const allEntries = await ctx.ledgerModel.find({ bookingId, tenantId });
        const debits = allEntries.reduce((s, e) => s + e.debitPaise, 0);
        const credits = allEntries.reduce((s, e) => s + e.creditPaise, 0);
        expect(debits).toBe(credits);
      });
    });

    it('should record dispute loss and flag for transfer review on payment.dispute.lost', async () => {
      await ctx.webhookProcessor.processEvent({
        entity: 'event',
        account_id: 'acc_main',
        event: 'payment.dispute.lost',
        contains: ['dispute'],
        payload: {
          dispute: {
            entity: {
              id: 'disp_1003',
              payment_id: rzpPaymentId,
              amount: 200000,
              currency: 'INR',
              status: 'lost',
            },
          },
        },
      } as any);

      await runInTenantContext({ tenantId: tenantId.toString() }, async () => {
        const updatedBooking = await ctx.bookingModel.findOne({ _id: bookingId, tenantId });
        expect(updatedBooking?.disputed).toBe(true);
        expect(updatedBooking?.transferReview).toBe(true);

        const allEntries = await ctx.ledgerModel.find({ bookingId, tenantId });
        const debits = allEntries.reduce((s, e) => s + e.debitPaise, 0);
        const credits = allEntries.reduce((s, e) => s + e.creditPaise, 0);
        expect(debits).toBe(credits);
      });
    });
  });
});
