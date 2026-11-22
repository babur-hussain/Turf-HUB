import mongoose from 'mongoose';
import { setupPaymentsTestContext } from './payments-test.helper';
import {
  BookingStatus,
  PaymentStatus,
  SlotStatus,
  DayType,
  SportType,
  VenueStatus,
  GroundStatus,
} from '@turfhub/shared';

describe('Payments: Capture Handling, Mismatch, Duplicates & Late Payments', () => {
  let ctx: Awaited<ReturnType<typeof setupPaymentsTestContext>>;
  let tenantId: mongoose.Types.ObjectId;
  let venueId: mongoose.Types.ObjectId;
  let groundId: mongoose.Types.ObjectId;
  let userId: mongoose.Types.ObjectId;
  let slotId: mongoose.Types.ObjectId;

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
    slotId = new mongoose.Types.ObjectId();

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
      razorpay: {
        linkedAccountId: `acc_test_owner_${Math.random().toString(36).substring(2, 9)}`,
        onboardingStatus: 'ACTIVATED',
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
        tiers: [{ hoursBeforeStart: 12, refundPercent: 100 }],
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

    const now = new Date();
    const startTime = new Date(now.getTime() + 24 * 3600 * 1000);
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
  });

  afterEach(async () => {
    ctx.razorpayService.clearMockData();
  });

  it('1. Standard capture: confirms booking, posts balanced ledger entry, creates transfer', async () => {
    const bookingRes = await ctx.bookingService.createOnlineBooking(
      userId.toString(),
      { groundId: groundId.toString(), slotIds: [slotId.toString()] },
      `idem_std_${Date.now()}`,
    );

    const paymentId = `pay_std_${Date.now()}`;
    ctx.mockGateway.setMockPayment(paymentId, {
      paymentId,
      orderId: bookingRes.gatewayOrderId,
      amountPaise: 200000,
      currency: 'INR',
      status: 'captured',
      method: 'upi',
      feePaise: 4000,
      taxPaise: 720,
      capturedAt: new Date(),
    });

    const captureRes = await ctx.paymentCaptureService.processPaymentCaptured({
      paymentId,
      orderId: bookingRes.gatewayOrderId,
    });

    expect(captureRes.success).toBe(true);

    const booking = await ctx.bookingModel.findOne({ _id: bookingRes.bookingId, tenantId });
    expect(booking.status).toBe(BookingStatus.CONFIRMED);

    const slot = await ctx.slotModel.findOne({ _id: slotId, tenantId });
    expect(slot.status).toBe(SlotStatus.BOOKED);

    const payment = await ctx.paymentModel.findOne({
      gatewayOrderId: bookingRes.gatewayOrderId,
      tenantId,
    });
    expect(payment.status).toBe(PaymentStatus.CAPTURED);
    expect(payment.feePaise).toBe(4000);

    // Ledger invariant check
    const inv = await ctx.ledgerService.verifyBookingInvariant(bookingRes.bookingId);
    expect(inv.balanced).toBe(true);

    // Transfer created and onHold (default AFTER_SLOT)
    const transfer = await ctx.transferModel.findOne({ bookingId: booking._id, tenantId });
    expect(transfer).toBeDefined();
    expect(transfer.status).toBe('PROCESSED');
    expect(transfer.onHold).toBe(true);
  });

  it('2. Amount mismatch: flags mismatch, does NOT confirm booking, slots remain HELD', async () => {
    const bookingRes = await ctx.bookingService.createOnlineBooking(
      userId.toString(),
      { groundId: groundId.toString(), slotIds: [slotId.toString()] },
      `idem_mis_${Date.now()}`,
    );

    const paymentId = `pay_mis_${Date.now()}`;
    // Expected 200000 paise (2000 INR), gateway reports 150000 paise
    ctx.mockGateway.setMockPayment(paymentId, {
      paymentId,
      orderId: bookingRes.gatewayOrderId,
      amountPaise: 150000,
      currency: 'INR',
      status: 'captured',
      method: 'upi',
      feePaise: 3000,
      taxPaise: 540,
    });

    const captureRes = await ctx.paymentCaptureService.processPaymentCaptured({
      paymentId,
      orderId: bookingRes.gatewayOrderId,
    });

    expect(captureRes.success).toBe(false);
    expect(captureRes.mismatch).toBe(true);

    const booking = await ctx.bookingModel.findOne({ _id: bookingRes.bookingId, tenantId });
    expect(booking.status).toBe(BookingStatus.PENDING_PAYMENT);
    expect(booking.paymentMismatch).toBe(true);

    const payment = await ctx.paymentModel.findOne({
      gatewayOrderId: bookingRes.gatewayOrderId,
      tenantId,
    });
    expect(payment.paymentMismatch).toBe(true);
    expect(payment.status).toBe(PaymentStatus.FAILED);
  });

  it('3. Duplicate payment: second payment for already confirmed booking auto-refunds 100%', async () => {
    const bookingRes = await ctx.bookingService.createOnlineBooking(
      userId.toString(),
      { groundId: groundId.toString(), slotIds: [slotId.toString()] },
      `idem_dup_${Date.now()}`,
    );

    const paymentId1 = `pay_dup1_${Date.now()}`;
    ctx.mockGateway.setMockPayment(paymentId1, {
      paymentId: paymentId1,
      orderId: bookingRes.gatewayOrderId,
      amountPaise: 200000,
      currency: 'INR',
      status: 'captured',
      method: 'upi',
    });

    // First payment confirms booking
    await ctx.paymentCaptureService.processPaymentCaptured({
      paymentId: paymentId1,
      orderId: bookingRes.gatewayOrderId,
    });

    // Second payment arrives with different payment ID
    const paymentId2 = `pay_dup2_${Date.now()}`;
    ctx.mockGateway.setMockPayment(paymentId2, {
      paymentId: paymentId2,
      orderId: bookingRes.gatewayOrderId,
      amountPaise: 200000,
      currency: 'INR',
      status: 'captured',
      method: 'card',
    });

    const dupRes = await ctx.paymentCaptureService.processPaymentCaptured({
      paymentId: paymentId2,
      orderId: bookingRes.gatewayOrderId,
    });

    expect(dupRes.success).toBe(true);
    expect(dupRes.duplicateRefunded).toBe(true);

    const dupPayment = await ctx.paymentModel.findOne({ gatewayPaymentId: paymentId2, tenantId });
    expect(dupPayment).toBeDefined();
    expect(dupPayment.duplicateRefunded).toBe(true);
    expect(dupPayment.status).toBe(PaymentStatus.REFUNDED);
  });

  it('4. Late payment: recovers booking when slots are still available', async () => {
    const bookingRes = await ctx.bookingService.createOnlineBooking(
      userId.toString(),
      { groundId: groundId.toString(), slotIds: [slotId.toString()] },
      `idem_late_${Date.now()}`,
    );

    // Simulate hold expiration
    await ctx.bookingService.expireBooking(bookingRes.bookingId);
    let booking = await ctx.bookingModel.findOne({ _id: bookingRes.bookingId, tenantId });
    expect(booking.status).toBe(BookingStatus.EXPIRED);

    // Slot is back to AVAILABLE
    let slot = await ctx.slotModel.findOne({ _id: slotId, tenantId });
    expect(slot.status).toBe(SlotStatus.AVAILABLE);

    // Payment arrives late!
    const paymentId = `pay_late_${Date.now()}`;
    ctx.mockGateway.setMockPayment(paymentId, {
      paymentId,
      orderId: bookingRes.gatewayOrderId,
      amountPaise: 200000,
      currency: 'INR',
      status: 'captured',
      method: 'upi',
    });

    const lateRes = await ctx.paymentCaptureService.processPaymentCaptured({
      paymentId,
      orderId: bookingRes.gatewayOrderId,
    });

    expect(lateRes.success).toBe(true);

    // Booking recovered to CONFIRMED!
    booking = await ctx.bookingModel.findOne({ _id: bookingRes.bookingId, tenantId });
    expect(booking.status).toBe(BookingStatus.CONFIRMED);

    slot = await ctx.slotModel.findOne({ _id: slotId, tenantId });
    expect(slot.status).toBe(SlotStatus.BOOKED);
  });

  it('5. Late payment: auto-refunds 100% with LATE_PAYMENT_SLOT_UNAVAILABLE when slots are taken', async () => {
    const bookingRes = await ctx.bookingService.createOnlineBooking(
      userId.toString(),
      { groundId: groundId.toString(), slotIds: [slotId.toString()] },
      `idem_late_taken_${Date.now()}`,
    );

    // Expire booking
    await ctx.bookingService.expireBooking(bookingRes.bookingId);

    // Another player takes the slot
    const anotherUser = new mongoose.Types.ObjectId();
    await ctx.slotModel.updateOne(
      { _id: slotId, tenantId },
      { $set: { status: SlotStatus.BOOKED, heldByUserId: anotherUser } },
    );

    // Payment arrives late
    const paymentId = `pay_late_taken_${Date.now()}`;
    ctx.mockGateway.setMockPayment(paymentId, {
      paymentId,
      orderId: bookingRes.gatewayOrderId,
      amountPaise: 200000,
      currency: 'INR',
      status: 'captured',
      method: 'upi',
    });

    const lateRes = await ctx.paymentCaptureService.processPaymentCaptured({
      paymentId,
      orderId: bookingRes.gatewayOrderId,
    });

    expect(lateRes.success).toBe(true);
    expect(lateRes.latePaymentRefunded).toBe(true);

    const payment = await ctx.paymentModel.findOne({
      gatewayOrderId: bookingRes.gatewayOrderId,
      tenantId,
    });
    expect(payment.status).toBe(PaymentStatus.REFUNDED);
  });
});
