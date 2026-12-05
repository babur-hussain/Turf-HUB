import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types, ClientSession } from 'mongoose';
import { GatewayFeePolicy, LedgerAccount, LedgerEntryType } from '@turfhub/shared';
import { LedgerEntry, LedgerEntryDocument } from '../schemas/ledger-entry.schema';

export class LedgerInvariantViolationError extends Error {
  constructor(message: string) {
    super(`Ledger invariant violation: ${message}`);
    this.name = 'LedgerInvariantViolationError';
  }
}

export interface PostPaymentCaptureLedgerParams {
  tenantId: Types.ObjectId | string;
  bookingId: Types.ObjectId | string;
  paymentId: Types.ObjectId | string;
  totalPaise: number;
  platformFeePaise?: number;
  taxablePlatformFeePaise: number;
  platformFeeGstPaise: number;
  ownerTransferPaise?: number;
  gatewayFeePolicy?: GatewayFeePolicy;
  gatewayFeePaise?: number;
  gatewayFeeWithTaxPaise?: number;
  routeTransferFeeWithTaxPaise?: number;
  gstMode?: string;
  session?: ClientSession;
}

export interface PostRefundLedgerParams {
  tenantId: Types.ObjectId | string;
  bookingId: Types.ObjectId | string;
  paymentId: Types.ObjectId | string;
  refundId?: Types.ObjectId | string;
  refundPaise: number;
  retainedPaise?: number;
  recalculatedPlatformFeePaise?: number;
  gatewayFeePolicy?: GatewayFeePolicy;
  platformFeeReversedPaise?: number;
  platformFeeGstReversedPaise?: number;
  ownerTransferReversedPaise?: number;
  gatewayFeeReversedPaise?: number;
  routeFeeReversedPaise?: number;
  session?: ClientSession;
}

@Injectable()
export class LedgerService {
  constructor(
    @InjectModel(LedgerEntry.name)
    private readonly ledgerModel: Model<LedgerEntryDocument>,
  ) {}

  /**
   * Records balanced double-entry ledger entries upon payment capture.
   * Total Debits strictly equals Total Credits.
   */
  async postPaymentCapture(params: PostPaymentCaptureLedgerParams): Promise<LedgerEntryDocument[]> {
    const tenantId = new Types.ObjectId(params.tenantId);
    const bookingId = new Types.ObjectId(params.bookingId);
    const paymentId = new Types.ObjectId(params.paymentId);
    const now = new Date();

    const existing = await this.ledgerModel
      .find({ paymentId, type: LedgerEntryType.PAYMENT_CAPTURE }, null, {
        session: params.session,
        bypassTenantGuard: true,
      } as any)
      .exec();
    if (existing.length > 0) {
      return existing as unknown as LedgerEntryDocument[];
    }

    const entries: Partial<LedgerEntry>[] = [];

    // 1. Inflow from Player (Gross booking value)
    entries.push(
      {
        tenantId,
        bookingId,
        paymentId,
        type: LedgerEntryType.PAYMENT_CAPTURE,
        direction: 'DEBIT',
        account: LedgerAccount.PLAYER_PAYMENT,
        amountPaise: params.totalPaise,
        occurredAt: now,
        meta: { description: 'Gross player payment received' },
      },
      {
        tenantId,
        bookingId,
        paymentId,
        type: LedgerEntryType.PAYMENT_CAPTURE,
        direction: 'CREDIT',
        account: LedgerAccount.OWNER_PAYABLE,
        amountPaise: params.totalPaise,
        occurredAt: now,
        meta: { description: 'Gross booking funds credited to owner payable' },
      },
    );

    // 2. Platform Fee & GST deductions from Owner Payable
    const totalPlatformFeeWithGst = params.taxablePlatformFeePaise + params.platformFeeGstPaise;

    if (totalPlatformFeeWithGst > 0) {
      entries.push({
        tenantId,
        bookingId,
        paymentId,
        type: LedgerEntryType.PLATFORM_FEE,
        direction: 'DEBIT',
        account: LedgerAccount.OWNER_PAYABLE,
        amountPaise: totalPlatformFeeWithGst,
        occurredAt: now,
        meta: { description: 'Platform fee & GST charged to owner' },
      });

      if (params.taxablePlatformFeePaise > 0) {
        entries.push({
          tenantId,
          bookingId,
          paymentId,
          type: LedgerEntryType.PLATFORM_FEE,
          direction: 'CREDIT',
          account: LedgerAccount.PLATFORM_FEE,
          amountPaise: params.taxablePlatformFeePaise,
          occurredAt: now,
          meta: { description: 'Platform commission revenue earned' },
        });
      }

      if (params.platformFeeGstPaise > 0) {
        entries.push({
          tenantId,
          bookingId,
          paymentId,
          type: LedgerEntryType.PLATFORM_FEE,
          direction: 'CREDIT',
          account: LedgerAccount.PLATFORM_FEE_GST,
          amountPaise: params.platformFeeGstPaise,
          occurredAt: now,
          meta: { description: 'GST liability on platform commission' },
        });
      }
    }

    // 3. Payment Gateway & Route fees
    const gatewayFee = params.gatewayFeePaise ?? params.gatewayFeeWithTaxPaise ?? 0;
    const policy = params.gatewayFeePolicy || GatewayFeePolicy.OWNER_BEARS;

    if (params.ownerTransferPaise !== undefined) {
      const routeFee = params.routeTransferFeeWithTaxPaise ?? 0;
      const expectedDeductions =
        totalPlatformFeeWithGst +
        (policy === GatewayFeePolicy.OWNER_BEARS ? gatewayFee + routeFee : 0);
      if (params.totalPaise - expectedDeductions !== params.ownerTransferPaise) {
        throw new LedgerInvariantViolationError(
          `Payment capture decomposition invariant violated: totalPaise (${params.totalPaise}) - deductions (${expectedDeductions}) != ownerTransferPaise (${params.ownerTransferPaise})`,
        );
      }
    }

    if (policy === GatewayFeePolicy.OWNER_BEARS) {
      if (gatewayFee > 0) {
        entries.push(
          {
            tenantId,
            bookingId,
            paymentId,
            type: LedgerEntryType.GATEWAY_FEE,
            direction: 'DEBIT',
            account: LedgerAccount.OWNER_PAYABLE,
            amountPaise: gatewayFee,
            occurredAt: now,
            meta: { description: 'Payment gateway fee recovered from owner' },
          },
          {
            tenantId,
            bookingId,
            paymentId,
            type: LedgerEntryType.GATEWAY_FEE,
            direction: 'CREDIT',
            account: LedgerAccount.GATEWAY_FEE,
            amountPaise: gatewayFee,
            occurredAt: now,
            meta: { description: 'Razorpay PG fee liability recognized' },
          },
        );
      }

      if (params.routeTransferFeeWithTaxPaise && params.routeTransferFeeWithTaxPaise > 0) {
        entries.push(
          {
            tenantId,
            bookingId,
            paymentId,
            type: LedgerEntryType.GATEWAY_FEE,
            direction: 'DEBIT',
            account: LedgerAccount.OWNER_PAYABLE,
            amountPaise: params.routeTransferFeeWithTaxPaise,
            occurredAt: now,
            meta: { description: 'Route transfer fee recovered from owner' },
          },
          {
            tenantId,
            bookingId,
            paymentId,
            type: LedgerEntryType.GATEWAY_FEE,
            direction: 'CREDIT',
            account: LedgerAccount.ROUTE_FEE,
            amountPaise: params.routeTransferFeeWithTaxPaise,
            occurredAt: now,
            meta: { description: 'Razorpay Route split fee liability recognized' },
          },
        );
      }
    } else {
      // PLATFORM_BEARS gateway fees
      if (gatewayFee > 0) {
        entries.push(
          {
            tenantId,
            bookingId,
            paymentId,
            type: LedgerEntryType.GATEWAY_FEE,
            direction: 'DEBIT',
            account: LedgerAccount.ADJUSTMENT,
            amountPaise: gatewayFee,
            occurredAt: now,
            meta: { description: 'Payment gateway fee absorbed by platform' },
          },
          {
            tenantId,
            bookingId,
            paymentId,
            type: LedgerEntryType.GATEWAY_FEE,
            direction: 'CREDIT',
            account: LedgerAccount.GATEWAY_FEE,
            amountPaise: gatewayFee,
            occurredAt: now,
            meta: { description: 'Razorpay PG fee liability recognized' },
          },
        );
      }
    }

    // Safety check: assert in-memory balance before insertion
    this.assertBalance(entries, bookingId.toString());

    return (await this.ledgerModel.insertMany(entries, {
      session: params.session,
    })) as unknown as LedgerEntryDocument[];
  }

  /**
   * Records ledger entries when a transfer is settled or processed to the owner.
   */
  async postTransferSettled(params: {
    tenantId: Types.ObjectId | string;
    bookingId: Types.ObjectId | string;
    transferId: Types.ObjectId | string;
    amountPaise: number;
    paymentId?: Types.ObjectId | string;
    gatewayTransferFeePaise?: number;
    session?: ClientSession;
  }): Promise<LedgerEntryDocument[]> {
    const tenantId = new Types.ObjectId(params.tenantId);
    const bookingId = new Types.ObjectId(params.bookingId);
    const transferId = new Types.ObjectId(params.transferId);
    const paymentId = params.paymentId ? new Types.ObjectId(params.paymentId) : undefined;
    const now = new Date();

    const entries: Partial<LedgerEntry>[] = [
      {
        tenantId,
        bookingId,
        paymentId,
        transferId,
        type: LedgerEntryType.TRANSFER_SETTLED,
        direction: 'DEBIT',
        account: LedgerAccount.OWNER_PAYABLE,
        amountPaise: params.amountPaise,
        occurredAt: now,
        meta: { description: 'Owner payable cleared upon transfer settlement' },
      },
      {
        tenantId,
        bookingId,
        paymentId,
        transferId,
        type: LedgerEntryType.TRANSFER_SETTLED,
        direction: 'CREDIT',
        account: LedgerAccount.OWNER_SETTLED,
        amountPaise: params.amountPaise,
        occurredAt: now,
        meta: { description: 'Funds successfully settled to owner linked account' },
      },
    ];

    this.assertBalance(entries, bookingId.toString());

    return (await this.ledgerModel.insertMany(entries, {
      session: params.session,
    })) as unknown as LedgerEntryDocument[];
  }

  /**
   * Records ledger entries for cancellation refund & fee adjustments.
   */
  async postRefund(params: PostRefundLedgerParams): Promise<LedgerEntryDocument[]> {
    const tenantId = new Types.ObjectId(params.tenantId);
    const bookingId = new Types.ObjectId(params.bookingId);
    const paymentId = new Types.ObjectId(params.paymentId);
    const refundId = params.refundId ? new Types.ObjectId(params.refundId) : undefined;
    const now = new Date();

    if (refundId) {
      const existing = await this.ledgerModel
        .find({ refundId, type: LedgerEntryType.REFUND }, null, {
          session: params.session,
          bypassTenantGuard: true,
        } as any)
        .exec();
      if (existing.length > 0) {
        return existing as unknown as LedgerEntryDocument[];
      }
    }

    const entries: Partial<LedgerEntry>[] = [];

    // Outflow to player
    if (params.refundPaise > 0) {
      entries.push(
        {
          tenantId,
          bookingId,
          paymentId,
          refundId,
          type: LedgerEntryType.REFUND,
          direction: 'DEBIT',
          account: LedgerAccount.REFUND,
          amountPaise: params.refundPaise,
          occurredAt: now,
          meta: { description: 'Customer refund issued' },
        },
        {
          tenantId,
          bookingId,
          paymentId,
          refundId,
          type: LedgerEntryType.REFUND,
          direction: 'CREDIT',
          account: LedgerAccount.PLAYER_PAYMENT,
          amountPaise: params.refundPaise,
          occurredAt: now,
          meta: { description: 'Player payment reduction due to refund' },
        },
      );
    }

    // Reversal of owner amount and platform fee adjustments
    const reversalDebits: Partial<LedgerEntry>[] = [];
    const reversalCredits: Partial<LedgerEntry>[] = [];

    const feeReversed = params.platformFeeReversedPaise || 0;
    const gstReversed = params.platformFeeGstReversedPaise || 0;
    const ownerReversed = params.ownerTransferReversedPaise || 0;

    if (feeReversed > 0) {
      reversalDebits.push({
        tenantId,
        bookingId,
        paymentId,
        refundId,
        type: LedgerEntryType.REVERSAL,
        direction: 'DEBIT',
        account: LedgerAccount.PLATFORM_FEE,
        amountPaise: feeReversed,
        occurredAt: now,
        meta: { description: 'Platform fee reversed on refunded portion' },
      });
    }

    if (gstReversed > 0) {
      reversalDebits.push({
        tenantId,
        bookingId,
        paymentId,
        refundId,
        type: LedgerEntryType.REVERSAL,
        direction: 'DEBIT',
        account: LedgerAccount.PLATFORM_FEE_GST,
        amountPaise: gstReversed,
        occurredAt: now,
        meta: { description: 'Platform fee GST liability reversed' },
      });
    }

    if (params.gatewayFeeReversedPaise && params.gatewayFeeReversedPaise > 0) {
      reversalDebits.push({
        tenantId,
        bookingId,
        paymentId,
        refundId,
        type: LedgerEntryType.REVERSAL,
        direction: 'DEBIT',
        account: LedgerAccount.GATEWAY_FEE,
        amountPaise: params.gatewayFeeReversedPaise,
        occurredAt: now,
        meta: { description: 'Gateway fee adjustment reversed' },
      });
    }

    if (params.routeFeeReversedPaise && params.routeFeeReversedPaise > 0) {
      reversalDebits.push({
        tenantId,
        bookingId,
        paymentId,
        refundId,
        type: LedgerEntryType.REVERSAL,
        direction: 'DEBIT',
        account: LedgerAccount.ROUTE_FEE,
        amountPaise: params.routeFeeReversedPaise,
        occurredAt: now,
        meta: { description: 'Route transfer fee adjustment reversed' },
      });
    }

    if (ownerReversed > 0) {
      reversalCredits.push({
        tenantId,
        bookingId,
        paymentId,
        refundId,
        type: LedgerEntryType.REVERSAL,
        direction: 'CREDIT',
        account: LedgerAccount.REVERSAL,
        amountPaise: ownerReversed,
        occurredAt: now,
        meta: { description: 'Owner share reversal from linked account' },
      });
    }

    entries.push(...reversalDebits, ...reversalCredits);
    this.assertBalance(entries, bookingId.toString());

    return (await this.ledgerModel.insertMany(entries, {
      session: params.session,
    })) as unknown as LedgerEntryDocument[];
  }

  /**
   * Records ledger entries when a dispute is opened by a player.
   */
  async postDisputeCreated(params: {
    tenantId: Types.ObjectId | string;
    bookingId: Types.ObjectId | string;
    paymentId: Types.ObjectId | string;
    amountPaise: number;
    session?: ClientSession;
  }): Promise<LedgerEntryDocument[]> {
    const tenantId = new Types.ObjectId(params.tenantId);
    const bookingId = new Types.ObjectId(params.bookingId);
    const paymentId = new Types.ObjectId(params.paymentId);
    const now = new Date();

    const entries: Partial<LedgerEntry>[] = [
      {
        tenantId,
        bookingId,
        paymentId,
        type: LedgerEntryType.DISPUTE,
        direction: 'DEBIT',
        account: LedgerAccount.DISPUTE,
        amountPaise: params.amountPaise,
        occurredAt: now,
        meta: { description: 'Dispute opened, funds placed on hold' },
      },
      {
        tenantId,
        bookingId,
        paymentId,
        type: LedgerEntryType.DISPUTE,
        direction: 'CREDIT',
        account: LedgerAccount.OWNER_PAYABLE,
        amountPaise: params.amountPaise,
        occurredAt: now,
        meta: { description: 'Owner payable reduced pending dispute' },
      },
    ];

    this.assertBalance(entries, bookingId.toString());
    return (await this.ledgerModel.insertMany(entries, {
      session: params.session,
    })) as unknown as LedgerEntryDocument[];
  }

  /**
   * Records ledger entries when a dispute is won in favour of the tenant.
   */
  async postDisputeWon(params: {
    tenantId: Types.ObjectId | string;
    bookingId: Types.ObjectId | string;
    paymentId: Types.ObjectId | string;
    amountPaise: number;
    session?: ClientSession;
  }): Promise<LedgerEntryDocument[]> {
    const tenantId = new Types.ObjectId(params.tenantId);
    const bookingId = new Types.ObjectId(params.bookingId);
    const paymentId = new Types.ObjectId(params.paymentId);
    const now = new Date();

    const entries: Partial<LedgerEntry>[] = [
      {
        tenantId,
        bookingId,
        paymentId,
        type: LedgerEntryType.DISPUTE,
        direction: 'DEBIT',
        account: LedgerAccount.OWNER_PAYABLE,
        amountPaise: params.amountPaise,
        occurredAt: now,
        meta: { description: 'Dispute won, funds restored to owner payable' },
      },
      {
        tenantId,
        bookingId,
        paymentId,
        type: LedgerEntryType.DISPUTE,
        direction: 'CREDIT',
        account: LedgerAccount.DISPUTE,
        amountPaise: params.amountPaise,
        occurredAt: now,
        meta: { description: 'Dispute hold released upon win' },
      },
    ];

    this.assertBalance(entries, bookingId.toString());
    return (await this.ledgerModel.insertMany(entries, {
      session: params.session,
    })) as unknown as LedgerEntryDocument[];
  }

  /**
   * Records ledger entries when a dispute is lost.
   */
  async postDisputeLost(params: {
    tenantId: Types.ObjectId | string;
    bookingId: Types.ObjectId | string;
    paymentId: Types.ObjectId | string;
    amountPaise: number;
    session?: ClientSession;
  }): Promise<LedgerEntryDocument[]> {
    const tenantId = new Types.ObjectId(params.tenantId);
    const bookingId = new Types.ObjectId(params.bookingId);
    const paymentId = new Types.ObjectId(params.paymentId);
    const now = new Date();

    const entries: Partial<LedgerEntry>[] = [
      {
        tenantId,
        bookingId,
        paymentId,
        type: LedgerEntryType.DISPUTE,
        direction: 'DEBIT',
        account: LedgerAccount.ADJUSTMENT,
        amountPaise: params.amountPaise,
        occurredAt: now,
        meta: { description: 'Dispute lost, funds recognized as loss' },
      },
      {
        tenantId,
        bookingId,
        paymentId,
        type: LedgerEntryType.DISPUTE,
        direction: 'CREDIT',
        account: LedgerAccount.DISPUTE,
        amountPaise: params.amountPaise,
        occurredAt: now,
        meta: { description: 'Dispute hold cleared upon loss' },
      },
    ];

    this.assertBalance(entries, bookingId.toString());
    return (await this.ledgerModel.insertMany(entries, {
      session: params.session,
    })) as unknown as LedgerEntryDocument[];
  }

  /**
   * Asserts the mathematical invariant for a booking:
   * sum(Debits) === sum(Credits).
   */
  async verifyBookingInvariant(bookingId: string | Types.ObjectId): Promise<{
    balanced: boolean;
    totalDebitsPaise: number;
    totalCreditsPaise: number;
  }> {
    const bOid = new Types.ObjectId(bookingId);
    const entries = await this.ledgerModel.find({ bookingId: bOid }, null, {
      bypassTenantGuard: true,
    } as any);

    let totalDebits = 0;
    let totalCredits = 0;

    for (const e of entries) {
      if (e.direction === 'DEBIT') totalDebits += e.amountPaise;
      else if (e.direction === 'CREDIT') totalCredits += e.amountPaise;
    }

    if (totalDebits !== totalCredits) {
      throw new LedgerInvariantViolationError(
        `Booking ${bookingId} ledger is unbalanced! Debits: ${totalDebits} paise, Credits: ${totalCredits} paise.`,
      );
    }

    return {
      balanced: true,
      totalDebitsPaise: totalDebits,
      totalCreditsPaise: totalCredits,
    };
  }

  private assertBalance(entries: Partial<LedgerEntry>[], contextId: string): void {
    let debits = 0;
    let credits = 0;
    for (const e of entries) {
      if (e.direction === 'DEBIT') debits += e.amountPaise || 0;
      else if (e.direction === 'CREDIT') credits += e.amountPaise || 0;
    }

    if (debits !== credits) {
      throw new LedgerInvariantViolationError(
        `Pre-insert ledger batch unbalanced for ${contextId}. Debits: ${debits}, Credits: ${credits}.`,
      );
    }
  }
}
