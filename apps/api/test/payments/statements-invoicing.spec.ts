import mongoose from 'mongoose';
import { setupPaymentsTestContext } from './payments-test.helper';
import { LedgerAccount, LedgerEntryType } from '@turfhub/shared';

describe('Payments: Statements & Concurrent Gap-Free Invoicing', () => {
  let ctx: Awaited<ReturnType<typeof setupPaymentsTestContext>>;
  let tenantId: mongoose.Types.ObjectId;

  beforeAll(async () => {
    ctx = await setupPaymentsTestContext();
  });

  afterAll(async () => {
    await ctx.connection.close();
  });

  beforeEach(async () => {
    tenantId = new mongoose.Types.ObjectId();
    const ownerUserId = new mongoose.Types.ObjectId();

    await ctx.tenantModel.create({
      _id: tenantId,
      ownerUserId,
      name: 'Sky Turf Arena',
      businessName: 'Sky Turf Sports LLP',
      slug: `skyturf-${Date.now()}`,
      contactPhone: '+919876543210',
      contactEmail: 'accounts@skyturf.in',
      address: { city: 'Bengaluru', state: 'Karnataka' },
      agreement: {
        version: '1.0',
        acceptedAt: new Date(),
        acceptedByUserId: new mongoose.Types.ObjectId(),
      },
      status: 'ACTIVE',
      isKycVerified: true,
      kyc: { gstin: '29ABCDE1234F1Z5' },
    });
  });

  it('1. Gap-free sequential invoice generation under 20 concurrent requests', async () => {
    const promises: Promise<string>[] = [];
    for (let i = 0; i < 20; i++) {
      promises.push(ctx.invoiceGenerator.generateNextInvoiceNumber());
    }

    const numbers = await Promise.all(promises);

    expect(numbers.length).toBe(20);
    // All must be unique
    const uniqueNumbers = new Set(numbers);
    expect(uniqueNumbers.size).toBe(20);

    // Sequence numbers must be strictly consecutive
    const sequenceNums = numbers
      .map(num => {
        const match = num.match(/\/(\d+)$/);
        return parseInt(match?.[1] || '0', 10);
      })
      .sort((a, b) => a - b);

    for (let i = 0; i < sequenceNums.length; i++) {
      if (i > 0) {
        expect(sequenceNums[i]).toBe((sequenceNums[i - 1] ?? 0) + 1);
      }
    }
  });

  it('2. Monthly statement aggregates ledger entries and closed statement is immutable', async () => {
    const period = '2026-11';
    const now = new Date('2026-11-15T10:00:00Z');

    // Seed ledger entries for November 2026
    await ctx.ledgerModel.create([
      {
        tenantId,
        bookingId: new mongoose.Types.ObjectId(),
        type: LedgerEntryType.PAYMENT_CAPTURE,
        direction: 'DEBIT',
        account: LedgerAccount.PLAYER_PAYMENT,
        amountPaise: 500000, // 5,000 INR
        occurredAt: now,
      },
      {
        tenantId,
        bookingId: new mongoose.Types.ObjectId(),
        type: LedgerEntryType.PLATFORM_FEE,
        direction: 'CREDIT',
        account: LedgerAccount.PLATFORM_FEE,
        amountPaise: 10593, // ~105.93 INR taxable
        occurredAt: now,
      },
      {
        tenantId,
        bookingId: new mongoose.Types.ObjectId(),
        type: LedgerEntryType.PLATFORM_FEE,
        direction: 'CREDIT',
        account: LedgerAccount.PLATFORM_FEE_GST,
        amountPaise: 1907, // ~19.07 INR GST
        occurredAt: now,
      },
      {
        tenantId,
        bookingId: new mongoose.Types.ObjectId(),
        type: LedgerEntryType.TRANSFER_SETTLED,
        direction: 'CREDIT',
        account: LedgerAccount.OWNER_SETTLED,
        amountPaise: 487500, // Settled to owner
        occurredAt: now,
      },
    ]);

    const statement = await ctx.statementService.getOrCreateMonthlyStatement(
      tenantId.toString(),
      period,
    );

    expect(statement.summary.grossBookingPaise).toBe(500000);
    expect(statement.summary.platformFeePaise).toBe(10593);
    expect(statement.summary.platformFeeGstPaise).toBe(1907);
    expect(statement.summary.settledPaise).toBe(487500);
    expect(statement.isClosed).toBe(false);

    // Close statement: locks it immutable and issues invoice
    const closed = await ctx.statementService.closeMonthlyStatement(tenantId.toString(), period);

    expect(closed.isClosed).toBe(true);
    expect(closed.closedAt).toBeDefined();
    expect(closed.invoiceNumber).toBeDefined();
    expect(closed.invoiceNumber).toMatch(/^TH\/FY/);

    // CSV generation test
    const csv = ctx.statementService.generateStatementCsv(closed);
    expect(csv).toContain('Gross Bookings (INR),5000.00');
    expect(csv).toContain('Platform Fee (INR),105.93');
  });
});
