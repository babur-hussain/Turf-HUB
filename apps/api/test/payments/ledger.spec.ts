import { describe, it, expect, beforeAll } from 'vitest';
import mongoose from 'mongoose';
import { GatewayFeePolicy } from '@turfhub/shared';
import { setupTestDb } from '../test-db.helper';
import {
  LedgerEntry,
  LedgerEntrySchema,
} from '../../src/modules/payments/schemas/ledger-entry.schema';
import {
  LedgerService,
  LedgerInvariantViolationError,
} from '../../src/modules/payments/services/ledger.service';

describe('Double-Entry Append-Only Money Ledger Tests', () => {
  let ledgerModel: mongoose.Model<any>;
  let ledgerService: LedgerService;

  beforeAll(async () => {
    await setupTestDb();
    ledgerModel =
      mongoose.models[LedgerEntry.name] || mongoose.model(LedgerEntry.name, LedgerEntrySchema);
    ledgerService = new LedgerService(ledgerModel as any);
  });

  it('strictly blocks updates and deletes on ledger_entries via appendOnlyPlugin', async () => {
    const tenantId = new mongoose.Types.ObjectId();
    const bookingId = new mongoose.Types.ObjectId();

    const entry = await ledgerModel.create({
      tenantId,
      bookingId,
      type: 'PAYMENT_CAPTURE',
      direction: 'DEBIT',
      account: 'PLAYER_PAYMENT',
      amountPaise: 100000,
    });

    // Attempting updateOne throws AppendOnlyViolationError
    await expect(
      ledgerModel.updateOne({ _id: entry._id, tenantId }, { $set: { amountPaise: 200000 } }),
    ).rejects.toThrow(/Append-only violation/);

    // Attempting deleteOne throws AppendOnlyViolationError
    await expect(ledgerModel.deleteOne({ _id: entry._id, tenantId })).rejects.toThrow(
      /Append-only violation/,
    );

    // Attempting findOneAndUpdate throws AppendOnlyViolationError
    await expect(
      ledgerModel.findOneAndUpdate({ _id: entry._id, tenantId }, { $set: { amountPaise: 300000 } }),
    ).rejects.toThrow(/Append-only violation/);
  });

  it('records balanced entries for payment capture and passes invariant verification', async () => {
    const tenantId = new mongoose.Types.ObjectId();
    const bookingId = new mongoose.Types.ObjectId();
    const paymentId = new mongoose.Types.ObjectId();

    // Total: 200,000 paise
    // Platform fee: 5,000 paise (taxable: 4237, GST: 763)
    // Gateway fee: 4,720 paise
    // Route fee: 486 paise
    // Owner transfer: 189,794 paise
    // Sum of credits: 189794 + 4237 + 763 + 4720 + 486 = 200,000 paise = Debits!
    await ledgerService.postPaymentCapture({
      tenantId,
      bookingId,
      paymentId,
      totalPaise: 200000,
      taxablePlatformFeePaise: 4237,
      platformFeeGstPaise: 763,
      ownerTransferPaise: 189794,
      gatewayFeePolicy: GatewayFeePolicy.OWNER_BEARS,
      gatewayFeeWithTaxPaise: 4720,
      routeTransferFeeWithTaxPaise: 486,
    });

    const result = await ledgerService.verifyBookingInvariant(bookingId.toString());
    expect(result.balanced).toBe(true);
    expect(result.totalDebitsPaise).toBe(result.totalCreditsPaise);
    expect(result.totalDebitsPaise).toBe(210206);
  });

  it('rejects posting an unbalanced batch with LedgerInvariantViolationError', async () => {
    const tenantId = new mongoose.Types.ObjectId();
    const bookingId = new mongoose.Types.ObjectId();
    const paymentId = new mongoose.Types.ObjectId();

    await expect(
      ledgerService.postPaymentCapture({
        tenantId,
        bookingId,
        paymentId,
        totalPaise: 200000,
        taxablePlatformFeePaise: 4000, // deliberately wrong sum!
        platformFeeGstPaise: 763,
        ownerTransferPaise: 189794,
        gatewayFeePolicy: GatewayFeePolicy.OWNER_BEARS,
        gatewayFeeWithTaxPaise: 4720,
        routeTransferFeeWithTaxPaise: 486,
      }),
    ).rejects.toThrow(LedgerInvariantViolationError);
  });
});
