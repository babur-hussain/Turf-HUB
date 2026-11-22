import mongoose from 'mongoose';
import { setupPaymentsTestContext } from './payments-test.helper';
import {
  BookingStatus,
  SlotStatus,
  DayType,
  SportType,
  SettlementMode,
  RazorpayOnboardingStatus,
  TransferStatus,
  VenueStatus,
  GroundStatus,
} from '@turfhub/shared';
import { TenantRazorpayStatusChangedEvent } from '../../src/common/events/tenant.events';

describe('Payments: Transfer Lifecycle, Holds, Parking & Safety Net', () => {
  let ctx: Awaited<ReturnType<typeof setupPaymentsTestContext>>;
  let tenantId: mongoose.Types.ObjectId;
  let venueId: mongoose.Types.ObjectId;
  let groundId: mongoose.Types.ObjectId;
  let userId: mongoose.Types.ObjectId;
  let linkedAccountId: string;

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
    linkedAccountId = `acc_arena_${Math.random().toString(36).substring(2, 9)}`;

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
      name: 'Arena Sports',
      businessName: 'Arena Sports Pvt Ltd',
      slug: `arena-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      contactPhone: '+919876543210',
      contactEmail: 'owner@arena.in',
      address: { city: 'Bengaluru', state: 'Karnataka' },
      agreement: { version: '1.0', acceptedAt: new Date(), acceptedByUserId: userId },
      status: 'ACTIVE',
      isKycVerified: true,
      commissionBps: 250,
      settlementMode: SettlementMode.AFTER_SLOT,
      razorpay: {
        linkedAccountId,
        onboardingStatus: RazorpayOnboardingStatus.ACTIVATED,
      },
    });

    await ctx.venueModel.create({
      _id: venueId,
      tenantId,
      name: 'Arena Central',
      slug: `arena-central-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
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
      sports: [SportType.FOOTBALL],
      timezone: 'Asia/Kolkata',
      status: VenueStatus.LIVE,
      cancellationPolicy: { tiers: [] },
    });

    await ctx.groundModel.create({
      _id: groundId,
      tenantId,
      venueId,
      name: 'Turf 1',
      sport: SportType.FOOTBALL,
      sizeLabel: 'Full Pitch',
      surface: 'Synthetic Turf',
      slotDurationMinutes: 60,
      bookingCutoffMinutes: 0,
      status: GroundStatus.ACTIVE,
    });

    await ctx.pricingRuleModel.create({
      tenantId,
      groundId,
      name: 'Flat Rate',
      dayTypes: [DayType.WEEKDAY, DayType.WEEKEND],
      startTime: '00:00',
      endTime: '23:59',
      pricePaise: 100000,
      effectiveFrom: new Date('2020-01-01'),
    });
  });

  it('1. SettlementMode.AFTER_SLOT: transfer placed on hold, released on booking.completed', async () => {
    const slotId = new mongoose.Types.ObjectId();
    const now = new Date();
    await ctx.slotModel.create({
      _id: slotId,
      tenantId,
      groundId,
      venueId,
      date: '2026-11-25',
      startTime: new Date(now.getTime() + 3600 * 1000),
      endTime: new Date(now.getTime() + 7200 * 1000),
      pricePaise: 100000,
      status: SlotStatus.AVAILABLE,
    });

    const bookingRes = await ctx.bookingService.createOnlineBooking(
      userId.toString(),
      { groundId: groundId.toString(), slotIds: [slotId.toString()] },
      `idem_slot_${Date.now()}`,
    );

    const paymentId = `pay_slot_${Date.now()}`;
    ctx.mockGateway.setMockPayment(paymentId, {
      paymentId,
      orderId: bookingRes.gatewayOrderId,
      amountPaise: 100000,
      currency: 'INR',
      status: 'captured',
    });

    await ctx.paymentCaptureService.processPaymentCaptured({
      paymentId,
      orderId: bookingRes.gatewayOrderId,
    });

    const transfer = await ctx.transferModel.findOne({
      bookingId: new mongoose.Types.ObjectId(bookingRes.bookingId),
      tenantId,
    });
    expect(transfer).toBeDefined();
    expect(transfer!.status).toBe(TransferStatus.PROCESSED);
    expect(transfer!.onHold).toBe(true);

    // Emit booking.completed -> transfer should be released
    await ctx.transferService.handleBookingCompleted({ bookingId: bookingRes.bookingId });

    const releasedTransfer = await ctx.transferModel.findOne({ _id: transfer!._id, tenantId });
    expect(releasedTransfer!.onHold).toBe(false);
    expect(releasedTransfer!.releasedAt).toBeDefined();
  });

  it('2. SettlementMode.INSTANT: transfer immediately released (onHold = false) and settled in ledger', async () => {
    // Update tenant to INSTANT
    await ctx.tenantModel.updateOne(
      { _id: tenantId },
      { $set: { settlementMode: SettlementMode.INSTANT } },
    );

    const slotId = new mongoose.Types.ObjectId();
    const now = new Date();
    await ctx.slotModel.create({
      _id: slotId,
      tenantId,
      groundId,
      venueId,
      date: '2026-11-25',
      startTime: new Date(now.getTime() + 3600 * 1000),
      endTime: new Date(now.getTime() + 7200 * 1000),
      pricePaise: 100000,
      status: SlotStatus.AVAILABLE,
    });

    const bookingRes = await ctx.bookingService.createOnlineBooking(
      userId.toString(),
      { groundId: groundId.toString(), slotIds: [slotId.toString()] },
      `idem_inst_${Date.now()}`,
    );

    const paymentId = `pay_inst_${Date.now()}`;
    ctx.mockGateway.setMockPayment(paymentId, {
      paymentId,
      orderId: bookingRes.gatewayOrderId,
      amountPaise: 100000,
      currency: 'INR',
      status: 'captured',
    });

    await ctx.paymentCaptureService.processPaymentCaptured({
      paymentId,
      orderId: bookingRes.gatewayOrderId,
    });

    const transfer = await ctx.transferModel.findOne({
      bookingId: new mongoose.Types.ObjectId(bookingRes.bookingId),
      tenantId,
    });
    expect(transfer).toBeDefined();
    expect(transfer!.status).toBe(TransferStatus.PROCESSED);
    expect(transfer!.onHold).toBe(false);

    // Ledger invariant holds
    const inv = await ctx.ledgerService.verifyBookingInvariant(bookingRes.bookingId);
    expect(inv.balanced).toBe(true);
  });

  it('3. Account not activated: transfer parked as PENDING and unparked on tenant activation event', async () => {
    const slotId = new mongoose.Types.ObjectId();
    const now = new Date();
    await ctx.slotModel.create({
      _id: slotId,
      tenantId,
      groundId,
      venueId,
      date: '2026-11-25',
      startTime: new Date(now.getTime() + 3600 * 1000),
      endTime: new Date(now.getTime() + 7200 * 1000),
      pricePaise: 100000,
      status: SlotStatus.AVAILABLE,
    });

    const bookingRes = await ctx.bookingService.createOnlineBooking(
      userId.toString(),
      { groundId: groundId.toString(), slotIds: [slotId.toString()] },
      `idem_park_${Date.now()}`,
    );

    // Put tenant in UNDER_REVIEW right before capture
    await ctx.tenantModel.updateOne(
      { _id: tenantId },
      { $set: { 'razorpay.onboardingStatus': RazorpayOnboardingStatus.UNDER_REVIEW } },
    );

    const paymentId = `pay_park_${Date.now()}`;
    ctx.mockGateway.setMockPayment(paymentId, {
      paymentId,
      orderId: bookingRes.gatewayOrderId,
      amountPaise: 100000,
      currency: 'INR',
      status: 'captured',
    });

    await ctx.paymentCaptureService.processPaymentCaptured({
      paymentId,
      orderId: bookingRes.gatewayOrderId,
    });

    let transfer = await ctx.transferModel.findOne({
      bookingId: new mongoose.Types.ObjectId(bookingRes.bookingId),
      tenantId,
    });
    expect(transfer).toBeDefined();
    expect(transfer!.status).toBe(TransferStatus.PENDING);
    expect(transfer!.notes?.reason).toBe('ACCOUNT_NOT_ACTIVATED');

    // Simulate tenant activation event
    await ctx.transferService.handleTenantStatusChanged(
      new TenantRazorpayStatusChangedEvent(
        tenantId.toString(),
        linkedAccountId,
        RazorpayOnboardingStatus.UNDER_REVIEW,
        RazorpayOnboardingStatus.ACTIVATED,
      ),
    );

    transfer = await ctx.transferModel.findOne({ _id: transfer!._id, tenantId });
    expect(transfer!.status).toBe(TransferStatus.PROCESSED);
    expect(transfer!.gatewayTransferId).toBeDefined();
  });

  it('4. Safety net job: releases transfers whose bookings completed > 30 minutes ago', async () => {
    const slotId = new mongoose.Types.ObjectId();
    const now = new Date();
    const startTime = new Date(now.getTime() + 3600 * 1000);
    const endTime = new Date(startTime.getTime() + 3600 * 1000);

    await ctx.slotModel.create({
      _id: slotId,
      tenantId,
      groundId,
      venueId,
      date: '2026-11-23',
      startTime,
      endTime,
      pricePaise: 100000,
      status: SlotStatus.AVAILABLE,
    });

    const bookingRes = await ctx.bookingService.createOnlineBooking(
      userId.toString(),
      { groundId: groundId.toString(), slotIds: [slotId.toString()] },
      `idem_safe_${Date.now()}`,
    );

    const paymentId = `pay_safe_${Date.now()}`;
    ctx.mockGateway.setMockPayment(paymentId, {
      paymentId,
      orderId: bookingRes.gatewayOrderId,
      amountPaise: 100000,
      currency: 'INR',
      status: 'captured',
    });

    await ctx.paymentCaptureService.processPaymentCaptured({
      paymentId,
      orderId: bookingRes.gatewayOrderId,
    });

    let transfer = await ctx.transferModel.findOne({
      bookingId: new mongoose.Types.ObjectId(bookingRes.bookingId),
      tenantId,
    });
    expect(transfer!.onHold).toBe(true);

    // Manually adjust booking.endTime to 45 mins ago and mark COMPLETED
    const pastEndTime = new Date(now.getTime() - 45 * 60 * 1000);
    await ctx.bookingModel.updateOne(
      { _id: bookingRes.bookingId, tenantId },
      { $set: { endTime: pastEndTime, status: BookingStatus.COMPLETED } },
    );

    // Run safety net hold release job
    const jobRes = await ctx.transferService.runSafetyNetHoldRelease();
    expect(jobRes.released).toBeGreaterThanOrEqual(1);

    transfer = await ctx.transferModel.findOne({ _id: transfer!._id, tenantId });
    expect(transfer!.onHold).toBe(false);
    expect(transfer!.releasedAt).toBeDefined();
  });
});
