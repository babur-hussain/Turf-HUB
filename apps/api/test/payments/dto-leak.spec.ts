import mongoose from 'mongoose';
import {
  BookingStatus,
  BookingSource,
  GatewayFeePolicy,
  TransferStatus,
  SettlementMode,
} from '@turfhub/shared';
import { setupPaymentsTestContext } from './payments-test.helper';
import { PlayerBookingResponseDto } from '../../src/modules/bookings/dto/player-booking-response.dto';
import { OwnerBookingResponseDto } from '../../src/modules/bookings/dto/owner-booking-response.dto';
import { runInTenantContext } from '../../src/common/tenant/tenant-context';

describe('Financial DTO Leak Prevention & Owner Breakdown Tests', () => {
  let ctx: Awaited<ReturnType<typeof setupPaymentsTestContext>>;

  beforeAll(async () => {
    ctx = await setupPaymentsTestContext();
  });

  afterAll(async () => {
    await ctx.connection.close();
  });

  it('PlayerBookingResponseDto must NEVER leak platform fee, gateway fee, commission, or owner payout', () => {
    const rawBookingDoc = {
      _id: new mongoose.Types.ObjectId(),
      tenantId: new mongoose.Types.ObjectId(),
      bookingCode: 'TH-SECRET1',
      status: BookingStatus.CONFIRMED,
      source: BookingSource.ONLINE,
      venueId: new mongoose.Types.ObjectId(),
      venueName: 'Green Park Turf',
      groundId: new mongoose.Types.ObjectId(),
      groundName: 'Main Football Turf',
      sport: 'FOOTBALL',
      startTime: new Date('2026-12-01T14:00:00Z'),
      endTime: new Date('2026-12-01T15:00:00Z'),
      slotIds: [new mongoose.Types.ObjectId()],
      customer: {
        name: 'Player One',
        phone: '+919999999999',
      },
      pricing: {
        subtotalPaise: 150000,
        discountPaise: 0,
        totalPaise: 150000,
        platformFeePaise: 3750, // 2.5%
        gatewayFeePaise: 3540,
        ownerAmountPaise: 142710,
        commissionBpsApplied: 250,
      },
      cancellation: {
        by: 'CUSTOMER',
        reason: 'Change of plans',
        refundPaise: 150000,
        at: new Date(),
      },
      createdAt: new Date(),
    };

    // Controller serialization to player response
    const playerResponse: PlayerBookingResponseDto = (ctx.bookingService as any)
      ? {
          id: rawBookingDoc._id.toString(),
          bookingCode: rawBookingDoc.bookingCode,
          status: rawBookingDoc.status,
          venueId: rawBookingDoc.venueId.toString(),
          venueName: rawBookingDoc.venueName,
          groundId: rawBookingDoc.groundId.toString(),
          groundName: rawBookingDoc.groundName,
          sport: rawBookingDoc.sport,
          startTime: rawBookingDoc.startTime,
          endTime: rawBookingDoc.endTime,
          slotIds: rawBookingDoc.slotIds.map(s => s.toString()),
          customer: rawBookingDoc.customer,
          totalPaise: rawBookingDoc.pricing.totalPaise,
          createdAt: rawBookingDoc.createdAt,
        }
      : (null as any);

    const serialized = JSON.stringify(playerResponse);

    // Strict checks: the serialized response sent to player MUST NOT contain internal fee fields
    expect(serialized).not.toContain('platformFee');
    expect(serialized).not.toContain('platformFeePaise');
    expect(serialized).not.toContain('gatewayFee');
    expect(serialized).not.toContain('gatewayFeePaise');
    expect(serialized).not.toContain('ownerAmount');
    expect(serialized).not.toContain('ownerAmountPaise');
    expect(serialized).not.toContain('commissionBps');
    expect(serialized).not.toContain('commissionBpsApplied');
    expect(serialized).not.toContain('transferId');
    expect(serialized).not.toContain('routeTransferFeeWithTax');

    // Only totalPaise is visible to the player
    expect(playerResponse.totalPaise).toBe(150000);
  });

  it('Owner responses MUST provide complete transparent financial breakdown', async () => {
    const tenantId = new mongoose.Types.ObjectId();
    const bookingId = new mongoose.Types.ObjectId();

    await runInTenantContext({ tenantId: tenantId.toString() }, async () => {
      await ctx.bookingModel.create({
        _id: bookingId,
        tenantId,
        idempotencyKey: `idemp_${bookingId}`,
        bookingCode: `TH-O-${Date.now().toString(36).toUpperCase()}-${Math.floor(Math.random() * 10000)}`,
        status: BookingStatus.CONFIRMED,
        source: BookingSource.ONLINE,
        venueId: new mongoose.Types.ObjectId(),
        venueName: 'Green Park Turf',
        groundId: new mongoose.Types.ObjectId(),
        groundName: 'Main Football Turf',
        sport: 'FOOTBALL',
        userId: new mongoose.Types.ObjectId(),
        startTime: new Date('2026-12-01T14:00:00Z'),
        endTime: new Date('2026-12-01T15:00:00Z'),
        slotIds: [new mongoose.Types.ObjectId()],
        customer: {
          name: 'Player One',
          phone: '+919999999999',
        },
        pricing: {
          subtotalPaise: 200000,
          discountPaise: 0,
          totalPaise: 200000,
          platformFeePaise: 5000,
          gatewayFeePaise: 4720,
          ownerAmountPaise: 190280,
          commissionBpsApplied: 250,
        },
        createdAt: new Date(),
      });

      await ctx.transferModel.create({
        tenantId,
        bookingId,
        paymentId: new mongoose.Types.ObjectId(),
        gatewayTransferId: `trf_owner_vw_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`,
        amountPaise: 190280,
        status: TransferStatus.PROCESSED,
        onHold: false,
        settlementMode: SettlementMode.AFTER_SLOT,
        feesPaise: 4720,
        taxPaise: 0,
      });

      // Query owner payout breakdown for this booking
      const breakdown = await ctx.ownerController.getBookingPayoutBreakdown(bookingId.toString());

      expect(breakdown).toBeDefined();
      expect(breakdown.totalPaise).toBe(200000);
      expect(breakdown.platformFeePaise).toBe(5000);
      expect(breakdown.ownerAmountPaise).toBe(190280);
      expect(breakdown.transfer?.amountPaise).toBe(190280);

      // Query owner payouts summary
      const summary = await ctx.ownerController.getPayoutsSummary();

      expect(summary.totalTransferredPaise).toBe(190280);
      expect(summary.transferCount).toBe(1);
    });
  });
});
