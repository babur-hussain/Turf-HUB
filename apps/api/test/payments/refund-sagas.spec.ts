import mongoose from 'mongoose';
import { vi } from 'vitest';
import { setupPaymentsTestContext } from './payments-test.helper';
import { runInTenantContext } from '../../src/common/tenant/tenant-context';
import {
  BookingStatus,
  SlotStatus,
  DayType,
  SportType,
  SettlementMode,
  RazorpayOnboardingStatus,
  RefundStatus,
  VenueStatus,
  GroundStatus,
} from '@turfhub/shared';

describe('Payments: Refund Sagas (Cases A, B, C, D) & Ledger Invariants', () => {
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
      firebaseUid: `fb-${userId}`,
      phone: `+9198${Math.floor(10000000 + Math.random() * 90000000)}`,
      name: 'Rahul Player',
      roles: ['PLAYER'],
    });

    await ctx.tenantModel.create({
      _id: tenantId,
      ownerUserId: userId,
      name: 'Powerplay Arena',
      businessName: 'Powerplay Arena LLP',
      slug: `powerplay-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      contactPhone: '+919876543210',
      contactEmail: 'owner@powerplay.in',
      address: { city: 'Bengaluru', state: 'Karnataka' },
      agreement: { version: '1.0', acceptedAt: new Date(), acceptedByUserId: userId },
      status: 'ACTIVE',
      isKycVerified: true,
      commissionBps: 250,
      settlementMode: SettlementMode.AFTER_SLOT,
      razorpay: {
        linkedAccountId: `acc_refund_${Math.random().toString(36).substring(2, 9)}`,
        onboardingStatus: RazorpayOnboardingStatus.ACTIVATED,
      },
    });

    await ctx.venueModel.create({
      _id: venueId,
      tenantId,
      name: 'Powerplay Arena Whitefield',
      slug: `powerplay-whitefield-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      contact: '+919876543210',
      address: {
        line1: '123 Main St',
        city: 'Bengaluru',
        state: 'Karnataka',
        pincode: '560001',
      },
      location: {
        type: 'Point',
        coordinates: [77.5946, 12.9716],
      },
      sports: [SportType.CRICKET],
      timezone: 'Asia/Kolkata',
      status: VenueStatus.LIVE,
      cancellationPolicy: {
        tiers: [
          { hoursBeforeStart: 24, refundPercent: 100 },
          { hoursBeforeStart: 12, refundPercent: 50 },
        ],
      },
    });

    await ctx.groundModel.create({
      _id: groundId,
      tenantId,
      venueId,
      name: 'Ground A',
      sport: SportType.CRICKET,
      sizeLabel: 'Full Pitch',
      surface: 'Synthetic Turf',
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
      pricePaise: 200000, // 2000 INR
      effectiveFrom: new Date('2020-01-01'),
    });
  });

  afterEach(async () => {
    ctx.razorpayService.clearMockData();
  });

  it('1. Case A: Transfer ON_HOLD, 100% refund -> reverses transfer, refunds 100%, fee becomes 0, ledger balances', async () => {
    const slotId = new mongoose.Types.ObjectId();
    const now = new Date();
    // 48 hours away -> 100% refund tier
    const startTime = new Date(now.getTime() + 48 * 3600 * 1000);
    const endTime = new Date(startTime.getTime() + 3600 * 1000);

    await ctx.slotModel.create({
      _id: slotId,
      tenantId,
      groundId,
      venueId,
      date: '2026-11-26',
      startTime,
      endTime,
      pricePaise: 200000,
      status: SlotStatus.AVAILABLE,
    });

    const bookingRes = await ctx.bookingService.createOnlineBooking(
      userId.toString(),
      { groundId: groundId.toString(), slotIds: [slotId.toString()] },
      `idem_case_a_${Date.now()}`,
    );

    const paymentId = `pay_case_a_${Date.now()}`;
    ctx.mockGateway.setMockPayment(paymentId, {
      paymentId,
      orderId: bookingRes.gatewayOrderId,
      amountPaise: 200000,
      currency: 'INR',
      status: 'captured',
    });

    await ctx.paymentCaptureService.processPaymentCaptured({
      paymentId,
      orderId: bookingRes.gatewayOrderId,
    });

    // Player cancels: 100% refund expected (200000 paise)
    const cancelRes = await ctx.bookingService.cancelPlayerBooking(
      userId.toString(),
      bookingRes.bookingId,
      { expectedRefundPaise: 200000, reason: 'Case A cancellation' },
    );

    expect(cancelRes.status).toBe(BookingStatus.CANCELLED);
    expect(cancelRes.cancellation?.refundPaise).toBe(200000);
    expect(cancelRes.pricing.platformFeePaise).toBe(0);

    // Transfer reversed
    const transfer = await ctx.transferModel.findOne({
      bookingId: new mongoose.Types.ObjectId(bookingRes.bookingId),
      tenantId,
    });
    expect(transfer!.reversedAmountPaise).toBe(transfer!.amountPaise);

    // Refund processed
    const refund = await ctx.refundModel.findOne({
      bookingId: new mongoose.Types.ObjectId(bookingRes.bookingId),
      tenantId,
    });
    expect(refund).toBeDefined();
    expect(refund!.status).toBe(RefundStatus.PROCESSED);
    expect(refund!.amountPaise).toBe(200000);

    // Ledger invariant check
    const inv = await ctx.ledgerService.verifyBookingInvariant(bookingRes.bookingId);
    expect(inv.balanced).toBe(true);
  });

  it('2. Case B: Transfer ON_HOLD, partial refund (50%) -> reverses transfer, creates replacement transfer for retained amount', async () => {
    const slotId = new mongoose.Types.ObjectId();
    const now = new Date();
    // 18 hours away -> 50% refund tier (>= 12h, < 24h)
    const startTime = new Date(now.getTime() + 18 * 3600 * 1000);
    const endTime = new Date(startTime.getTime() + 3600 * 1000);

    await ctx.slotModel.create({
      _id: slotId,
      tenantId,
      groundId,
      venueId,
      date: '2026-11-25',
      startTime,
      endTime,
      pricePaise: 200000,
      status: SlotStatus.AVAILABLE,
    });

    const bookingRes = await ctx.bookingService.createOnlineBooking(
      userId.toString(),
      { groundId: groundId.toString(), slotIds: [slotId.toString()] },
      `idem_case_b_${Date.now()}`,
    );

    const paymentId = `pay_case_b_${Date.now()}`;
    ctx.mockGateway.setMockPayment(paymentId, {
      paymentId,
      orderId: bookingRes.gatewayOrderId,
      amountPaise: 200000,
      currency: 'INR',
      status: 'captured',
    });

    await ctx.paymentCaptureService.processPaymentCaptured({
      paymentId,
      orderId: bookingRes.gatewayOrderId,
    });

    // 50% refund = 100000 paise refund, 100000 paise retained
    const cancelRes = await ctx.bookingService.cancelPlayerBooking(
      userId.toString(),
      bookingRes.bookingId,
      { expectedRefundPaise: 100000, reason: 'Case B cancellation' },
    );

    expect(cancelRes.status).toBe(BookingStatus.CANCELLED);
    expect(cancelRes.cancellation?.refundPaise).toBe(100000);

    // Platform fee recalculated on retained amount only: 2.5% of 100,000 = 2500 paise
    expect(cancelRes.pricing.platformFeePaise).toBe(2500);

    const refund = await ctx.refundModel.findOne({
      bookingId: new mongoose.Types.ObjectId(bookingRes.bookingId),
      tenantId,
    });
    expect(refund!.status).toBe(RefundStatus.PROCESSED);
    expect(refund!.amountPaise).toBe(100000);

    // Ledger invariant check
    const inv = await ctx.ledgerService.verifyBookingInvariant(bookingRes.bookingId);
    expect(inv.balanced).toBe(true);
  });

  it('3. Case C: Settled transfer reversal failure -> flags REFUND_BLOCKED_REVERSAL, admin fallback force-refund works', async () => {
    const slotId = new mongoose.Types.ObjectId();
    const now = new Date();
    const startTime = new Date(now.getTime() + 48 * 3600 * 1000);
    const endTime = new Date(startTime.getTime() + 3600 * 1000);

    await ctx.slotModel.create({
      _id: slotId,
      tenantId,
      groundId,
      venueId,
      date: '2026-11-26',
      startTime,
      endTime,
      pricePaise: 200000,
      status: SlotStatus.AVAILABLE,
    });

    const bookingRes = await ctx.bookingService.createOnlineBooking(
      userId.toString(),
      { groundId: groundId.toString(), slotIds: [slotId.toString()] },
      `idem_case_c_${Date.now()}`,
    );

    const paymentId = `pay_case_c_${Date.now()}`;
    ctx.mockGateway.setMockPayment(paymentId, {
      paymentId,
      orderId: bookingRes.gatewayOrderId,
      amountPaise: 200000,
      currency: 'INR',
      status: 'captured',
    });

    await ctx.paymentCaptureService.processPaymentCaptured({
      paymentId,
      orderId: bookingRes.gatewayOrderId,
    });

    // Manually mark transfer as already settled (on_hold = false)
    await ctx.transferModel.updateOne(
      { bookingId: new mongoose.Types.ObjectId(bookingRes.bookingId), tenantId },
      { $set: { onHold: false } },
    );

    // Simulate transfer reversal failure (e.g. linked account has insufficient funds)
    const spy = vi
      .spyOn(ctx.mockGateway, 'reverseTransfer')
      .mockRejectedValueOnce(new Error('Insufficient balance in linked account'));

    const sagaRes = await ctx.refundSagaService.executeRefundSaga({
      bookingId: bookingRes.bookingId,
      refundPaise: 200000,
      retainedPaise: 0,
      reason: 'Case C cancellation test',
      initiatedBy: 'PLAYER',
    });

    expect(sagaRes.blocked).toBe(true);
    expect(sagaRes.refund.status).toBe('REFUND_BLOCKED_REVERSAL');

    spy.mockRestore();

    // Admin executes fallback force-refund
    const forceRes = await ctx.refundSagaService.forceAdminRefund(
      bookingRes.bookingId,
      'super_admin_user',
    );
    expect(forceRes.status).toBe(RefundStatus.PROCESSED);
    expect(forceRes.sagaStep).toBe('FORCE_REFUNDED_PLATFORM');
  });

  it('4. Case D: Owner cancellation -> 100% refund, platform fee is 0, transfer reversed', async () => {
    const slotId = new mongoose.Types.ObjectId();
    const now = new Date();
    const startTime = new Date(now.getTime() + 2 * 3600 * 1000);
    const endTime = new Date(startTime.getTime() + 3600 * 1000);

    await ctx.slotModel.create({
      _id: slotId,
      tenantId,
      groundId,
      venueId,
      date: '2026-11-24',
      startTime,
      endTime,
      pricePaise: 200000,
      status: SlotStatus.AVAILABLE,
    });

    const bookingRes = await ctx.bookingService.createOnlineBooking(
      userId.toString(),
      { groundId: groundId.toString(), slotIds: [slotId.toString()] },
      `idem_case_d_${Date.now()}`,
    );

    const paymentId = `pay_case_d_${Date.now()}`;
    ctx.mockGateway.setMockPayment(paymentId, {
      paymentId,
      orderId: bookingRes.gatewayOrderId,
      amountPaise: 200000,
      currency: 'INR',
      status: 'captured',
    });

    await ctx.paymentCaptureService.processPaymentCaptured({
      paymentId,
      orderId: bookingRes.gatewayOrderId,
    });

    // Owner cancels booking
    let cancelRes: any;
    await runInTenantContext({ tenantId: tenantId.toString() }, async () => {
      cancelRes = await ctx.bookingService.cancelOwnerBooking(
        tenantId.toString(),
        bookingRes.bookingId,
        { userId: 'owner_user_1', role: 'OWNER' },
        { reason: 'Pitch maintenance' },
      );
    });

    expect(cancelRes.status).toBe(BookingStatus.CANCELLED);
    expect(cancelRes.cancellation?.by).toBe('TURF_OWNER');
    expect(cancelRes.cancellation?.refundPaise).toBe(200000);
    expect(cancelRes.pricing.platformFeePaise).toBe(0);

    const refund = await ctx.refundModel.findOne({
      bookingId: new mongoose.Types.ObjectId(bookingRes.bookingId),
      tenantId,
    });
    expect(refund!.status).toBe(RefundStatus.PROCESSED);
    expect(refund!.amountPaise).toBe(200000);

    // Ledger invariant check
    const inv = await ctx.ledgerService.verifyBookingInvariant(bookingRes.bookingId);
    expect(inv.balanced).toBe(true);
  });
});
