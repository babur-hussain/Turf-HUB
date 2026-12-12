import { Injectable, Logger, Inject, NotFoundException, BadRequestException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { ConfigService } from '@nestjs/config';
import { OnEvent } from '@nestjs/event-emitter';
import {
  GatewayFeePolicy,
  RazorpayOnboardingStatus,
  SettlementMode,
  TransferStatus,
} from '@turfhub/shared';
import { Transfer, TransferDocument } from '../schemas/transfer.schema';
import { TRANSFER_PORT, TransferPort } from '../ports/payment-gateway.port';
import { LedgerService } from './ledger.service';
import { calculateOwnerTransfer } from '../utils/payment-math.helper';
import { TenantRazorpayStatusChangedEvent } from '../../../common/events/tenant.events';

@Injectable()
export class TransferService {
  private readonly logger = new Logger(TransferService.name);

  constructor(
    @InjectModel(Transfer.name)
    private readonly transferModel: Model<TransferDocument>,
    @InjectModel('Booking')
    private readonly bookingModel: Model<any>,
    @InjectModel('Payment')
    private readonly paymentModel: Model<any>,
    @Inject(TRANSFER_PORT)
    private readonly transferPort: TransferPort,
    private readonly ledgerService: LedgerService,
    private readonly configService: ConfigService,
  ) {}

  /**
   * Creates or parks a Route transfer for a captured booking payment.
   */
  async createTransferForBooking(
    booking: any,
    payment: any,
    tenant: any,
  ): Promise<TransferDocument | null> {
    // 1. Check idempotency (allow creating a replacement transfer if prior transfer was REVERSED)
    const existing = await this.transferModel.findOne(
      { bookingId: booking._id, status: { $ne: TransferStatus.REVERSED } },
      null,
      { bypassTenantGuard: true } as any,
    );
    if (existing) {
      this.logger.debug(`Active transfer already exists for booking ${booking._id}`);
      return existing as unknown as TransferDocument;
    }

    const totalPaise = booking.pricing?.totalPaise || 0;
    const platformFeePaise = booking.pricing?.platformFeePaise || 0;
    const policy =
      tenant.gatewayFeePolicy ||
      this.configService.get<GatewayFeePolicy>('GATEWAY_FEE_POLICY_DEFAULT') ||
      GatewayFeePolicy.OWNER_BEARS;
    const routeFeeBps = this.configService.get<number>('ROUTE_FEE_BPS') || 25;
    const gstRateBps = this.configService.get<number>('GST_RATE_BPS') || 1800;
    const capturedGatewayFee = (payment.feePaise || 0) + (payment.taxPaise || 0);

    // 2. Closed-form circularity math
    const { ownerTransferPaise, routeTransferFeeWithTax } = calculateOwnerTransfer(
      totalPaise,
      platformFeePaise,
      policy,
      routeFeeBps,
      gstRateBps,
      capturedGatewayFee,
    );

    // 3. Guard rail check: 0 < ownerTransferPaise <= totalPaise - platformFeePaise
    if (ownerTransferPaise <= 0 || ownerTransferPaise > totalPaise - platformFeePaise) {
      this.logger.error(
        `TRANSFER_REVIEW triggered for booking ${booking._id}: ownerTransferPaise=${ownerTransferPaise} out of bounds (total=${totalPaise}, fee=${platformFeePaise})`,
      );
      await this.bookingModel.updateOne({ _id: booking._id }, { $set: { transferReview: true } }, {
        bypassTenantGuard: true,
      } as any);
      return null;
    }

    // 4. Linked account & activation check
    const linkedAccountId = tenant.razorpay?.linkedAccountId;
    const isActivated = tenant.razorpay?.onboardingStatus === RazorpayOnboardingStatus.ACTIVATED;

    const settlementMode = tenant.settlementMode || SettlementMode.AFTER_SLOT;
    let onHold = false;
    let holdUntil: Date | undefined;

    if (settlementMode === SettlementMode.INSTANT) {
      onHold = false;
    } else if (settlementMode === SettlementMode.AFTER_SLOT) {
      onHold = true;
    } else if (settlementMode === SettlementMode.T_PLUS_N) {
      onHold = true;
      const delayDays = tenant.settlementDelayDays || 2;
      const baseTime = booking.endTime ? new Date(booking.endTime) : new Date();
      holdUntil = new Date(baseTime.getTime() + delayDays * 86400000);
    }

    // If tenant account is not activated, park transfer as PENDING
    if (!linkedAccountId || !isActivated) {
      this.logger.warn(
        `Tenant ${tenant._id} account not activated. Parking transfer for booking ${booking._id} as PENDING.`,
      );
      const parkedTransfer = new this.transferModel({
        tenantId: tenant._id,
        bookingId: booking._id,
        paymentId: payment._id,
        amountPaise: ownerTransferPaise,
        status: TransferStatus.PENDING,
        onHold,
        holdUntil,
        settlementMode,
        notes: {
          reason: 'ACCOUNT_NOT_ACTIVATED',
          targetLinkedAccountId: linkedAccountId || 'NONE',
        },
      });
      await parkedTransfer.save();

      await this.bookingModel.updateOne(
        { _id: booking._id },
        { $set: { transferId: parkedTransfer._id } },
        { bypassTenantGuard: true } as any,
      );
      return parkedTransfer;
    }

    // 5. Execute gateway Route transfer
    try {
      const gatewayTransfer = await this.transferPort.createTransfer({
        paymentId: payment.gatewayPaymentId,
        linkedAccountId,
        amountPaise: ownerTransferPaise,
        currency: 'INR',
        onHold,
        holdUntil,
        notes: {
          bookingId: booking._id.toString(),
          bookingCode: booking.bookingCode,
        },
      });

      const transferDoc = new this.transferModel({
        tenantId: tenant._id,
        bookingId: booking._id,
        paymentId: payment._id,
        gatewayTransferId: gatewayTransfer.transferId,
        amountPaise: ownerTransferPaise,
        status: TransferStatus.PROCESSED,
        onHold: gatewayTransfer.onHold ?? onHold,
        holdUntil,
        settlementMode,
        feesPaise: gatewayTransfer.feesPaise || routeTransferFeeWithTax,
        taxPaise: gatewayTransfer.taxPaise || 0,
        processedAt: new Date(),
      });
      await transferDoc.save();

      await this.bookingModel.updateOne(
        { _id: booking._id },
        { $set: { transferId: transferDoc._id } },
        { bypassTenantGuard: true } as any,
      );

      // If instant (not on hold), post ledger entry immediately
      if (!transferDoc.onHold) {
        await this.ledgerService.postTransferSettled({
          tenantId: tenant._id.toString(),
          bookingId: booking._id.toString(),
          transferId: transferDoc._id.toString(),
          amountPaise: transferDoc.amountPaise,
          gatewayTransferFeePaise: transferDoc.feesPaise,
        });
      }

      return transferDoc;
    } catch (err: any) {
      this.logger.error(`Failed to execute transfer for booking ${booking._id}: ${err.message}`);
      const failedTransfer = new this.transferModel({
        tenantId: tenant._id,
        bookingId: booking._id,
        paymentId: payment._id,
        amountPaise: ownerTransferPaise,
        status: TransferStatus.FAILED,
        onHold,
        holdUntil,
        settlementMode,
        error: {
          code: 'TRANSFER_CREATION_FAILED',
          message: err.message,
          at: new Date(),
        },
      });
      await failedTransfer.save();

      await this.bookingModel.updateOne(
        { _id: booking._id },
        { $set: { transferId: failedTransfer._id, transferReview: true } },
        { bypassTenantGuard: true } as any,
      );
      return failedTransfer;
    }
  }

  /**
   * Releases an on-hold transfer (sets on_hold: false) and writes ledger entry.
   */
  async releaseTransferHold(transferId: string, actor = 'SYSTEM'): Promise<TransferDocument> {
    const transfer = await this.transferModel.findById(transferId, null, {
      bypassTenantGuard: true,
    } as any);
    if (!transfer) {
      throw new NotFoundException({
        code: 'TRANSFER_NOT_FOUND',
        message: 'Transfer not found',
      });
    }

    if (!transfer.onHold) {
      this.logger.debug(`Transfer ${transferId} is already released`);
      return transfer as unknown as TransferDocument;
    }

    if (!transfer.gatewayTransferId) {
      throw new BadRequestException({
        code: 'GATEWAY_TRANSFER_ID_MISSING',
        message: 'Transfer has no gateway transfer ID',
      });
    }

    // Call Razorpay modifyHold API
    await this.transferPort.modifyHold(transfer.gatewayTransferId, { onHold: false });

    transfer.onHold = false;
    transfer.releasedAt = new Date();
    await transfer.save();

    // Post to ledger: settlement to owner
    await this.ledgerService.postTransferSettled({
      tenantId: transfer.tenantId.toString(),
      bookingId: transfer.bookingId.toString(),
      transferId: transfer._id.toString(),
      amountPaise: transfer.amountPaise,
      gatewayTransferFeePaise: transfer.feesPaise,
    });

    this.logger.log(
      `Released hold on transfer ${transfer._id} (Booking ${transfer.bookingId}) by ${actor}`,
    );
    return transfer as unknown as TransferDocument;
  }

  /**
   * Event listener: On account activation, process all parked PENDING transfers for that tenant.
   */
  @OnEvent('tenant.razorpayStatusChanged')
  async handleTenantStatusChanged(event: TenantRazorpayStatusChangedEvent) {
    if (event.newStatus !== RazorpayOnboardingStatus.ACTIVATED) {
      return;
    }

    this.logger.log(`Tenant ${event.tenantId} activated. Unparking pending transfers...`);

    const pendingTransfers = await this.transferModel.find(
      {
        tenantId: new Types.ObjectId(event.tenantId),
        status: TransferStatus.PENDING,
      },
      null,
      { bypassTenantGuard: true } as any,
    );

    for (const transfer of pendingTransfers) {
      try {
        const payment: any = await this.paymentModel.findById(transfer.paymentId, null, {
          bypassTenantGuard: true,
        } as any);

        if (!payment || !payment.gatewayPaymentId) {
          continue;
        }

        const gatewayResult = await this.transferPort.createTransfer({
          paymentId: payment.gatewayPaymentId,
          linkedAccountId: event.linkedAccountId,
          amountPaise: transfer.amountPaise,
          currency: 'INR',
          onHold: transfer.onHold,
          holdUntil: transfer.holdUntil,
          notes: {
            bookingId: transfer.bookingId.toString(),
            unparkedAt: new Date().toISOString(),
          },
        });

        transfer.gatewayTransferId = gatewayResult.transferId;
        transfer.status = TransferStatus.PROCESSED;
        transfer.onHold = gatewayResult.onHold ?? transfer.onHold;
        transfer.feesPaise = gatewayResult.feesPaise || transfer.feesPaise;
        transfer.taxPaise = gatewayResult.taxPaise || transfer.taxPaise;
        transfer.processedAt = new Date();
        await transfer.save();

        if (!transfer.onHold) {
          await this.ledgerService.postTransferSettled({
            tenantId: event.tenantId,
            bookingId: transfer.bookingId.toString(),
            transferId: transfer._id.toString(),
            amountPaise: transfer.amountPaise,
            gatewayTransferFeePaise: transfer.feesPaise,
          });
        }

        this.logger.log(`Successfully unparked transfer ${transfer._id}`);
      } catch (err: any) {
        this.logger.error(`Failed to unpark transfer ${transfer._id}: ${err.message}`);
      }
    }
  }

  /**
   * Event listener: On booking.completed or booking.noShow, release hold.
   */
  @OnEvent('booking.completed')
  async handleBookingCompleted(event: any) {
    const bookingId = event.bookingId || event.booking?._id?.toString() || event._id?.toString();
    if (bookingId) {
      await this.releaseHoldForBooking(bookingId);
    }
  }

  @OnEvent('booking.noShow')
  async handleBookingNoShow(event: any) {
    const bookingId = event.bookingId || event.booking?._id?.toString() || event._id?.toString();
    if (bookingId) {
      await this.releaseHoldForBooking(bookingId);
    }
  }

  private async releaseHoldForBooking(bookingId: string) {
    try {
      const transfer = await this.transferModel.findOne(
        { bookingId: new Types.ObjectId(bookingId) },
        null,
        { bypassTenantGuard: true } as any,
      );

      if (transfer && transfer.status === TransferStatus.PROCESSED && transfer.onHold) {
        await this.releaseTransferHold(transfer._id.toString(), 'BOOKING_END_EVENT');
      }
    } catch (err: any) {
      this.logger.error(`Error releasing hold for booking ${bookingId}: ${err.message}`);
    }
  }

  /**
   * Safety net: Finds ON_HOLD transfers whose bookings ended > 30 minutes ago and releases them.
   */
  async runSafetyNetHoldRelease(): Promise<{ checked: number; released: number }> {
    const thirtyMinutesAgo = new Date(Date.now() - 30 * 60 * 1000);

    const onHoldTransfers = await this.transferModel.find(
      { status: TransferStatus.PROCESSED, onHold: true },
      null,
      { bypassTenantGuard: true } as any,
    );

    let released = 0;
    for (const transfer of onHoldTransfers) {
      const booking: any = await this.bookingModel.findById(transfer.bookingId, null, {
        bypassTenantGuard: true,
      } as any);

      if (booking && booking.endTime && new Date(booking.endTime) < thirtyMinutesAgo) {
        try {
          await this.releaseTransferHold(transfer._id.toString(), 'SAFETY_NET_JOB');
          released++;
        } catch (err: any) {
          this.logger.error(
            `Safety net failed to release transfer ${transfer._id}: ${err.message}`,
          );
        }
      }
    }

    return { checked: onHoldTransfers.length, released };
  }
}
