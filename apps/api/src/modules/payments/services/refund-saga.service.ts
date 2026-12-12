import { Injectable, Logger, Inject, NotFoundException, BadRequestException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { GatewayFeePolicy, RefundStatus, TransferStatus } from '@turfhub/shared';
import { Refund, RefundDocument } from '../schemas/refund.schema';
import { Transfer, TransferDocument } from '../schemas/transfer.schema';
import { Payment, PaymentDocument } from '../schemas/payment.schema';
import {
  REFUND_PORT,
  RefundPort,
  TRANSFER_PORT,
  TransferPort,
} from '../ports/payment-gateway.port';
import { LedgerService } from './ledger.service';
import { TransferService } from './transfer.service';

export interface ExecuteRefundSagaParams {
  bookingId: string;
  refundPaise: number;
  retainedPaise: number;
  reason?: string;
  initiatedBy: 'PLAYER' | 'OWNER' | 'ADMIN';
}

@Injectable()
export class RefundSagaService {
  private readonly logger = new Logger(RefundSagaService.name);

  constructor(
    @InjectModel(Refund.name)
    private readonly refundModel: Model<RefundDocument>,
    @InjectModel(Transfer.name)
    private readonly transferModel: Model<TransferDocument>,
    @InjectModel(Payment.name)
    private readonly paymentModel: Model<PaymentDocument>,
    @InjectModel('Booking')
    private readonly bookingModel: Model<any>,
    @InjectModel('Tenant')
    private readonly tenantModel: Model<any>,
    @Inject(REFUND_PORT)
    private readonly refundPort: RefundPort,
    @Inject(TRANSFER_PORT)
    private readonly transferPort: TransferPort,
    private readonly ledgerService: LedgerService,
    private readonly transferService: TransferService,
  ) {}

  /**
   * Executes refund saga covering Cases A, B, C, and D.
   */
  async executeRefundSaga(params: ExecuteRefundSagaParams): Promise<{
    refund: RefundDocument;
    blocked?: boolean;
    success: boolean;
  }> {
    const booking: any = await this.bookingModel.findById(params.bookingId, null, {
      bypassTenantGuard: true,
    } as any);
    if (!booking) {
      throw new NotFoundException({
        code: 'BOOKING_NOT_FOUND',
        message: 'Booking not found',
      });
    }

    if (!booking.paymentId) {
      throw new BadRequestException({
        code: 'NO_PAYMENT_FOR_BOOKING',
        message: 'Cannot refund a booking with no payment record',
      });
    }

    const payment = await this.paymentModel.findById(booking.paymentId, null, {
      bypassTenantGuard: true,
    } as any);
    if (!payment || !payment.gatewayPaymentId) {
      throw new BadRequestException({
        code: 'GATEWAY_PAYMENT_MISSING',
        message: 'No gateway payment found to refund',
      });
    }

    const tenant: any = await this.tenantModel.findById(booking.tenantId, null, {
      bypassTenantGuard: true,
    } as any);
    const policy = tenant?.gatewayFeePolicy || GatewayFeePolicy.OWNER_BEARS;

    // 1. Initialize or find existing Refund document
    let refundDoc: any = await this.refundModel.findOne(
      {
        tenantId: booking.tenantId,
        bookingId: booking._id,
        paymentId: payment._id,
      },
      null,
      { bypassTenantGuard: true } as any,
    );

    if (refundDoc && refundDoc.status === RefundStatus.PROCESSED && refundDoc.gatewayRefundId) {
      // Idempotent guard: ensure ledger posted too in case crash occurred after gatewayRefundId write
      await this.ledgerService.postRefund({
        tenantId: booking.tenantId.toString(),
        bookingId: booking._id.toString(),
        paymentId: payment._id.toString(),
        refundId: refundDoc._id.toString(),
        refundPaise: refundDoc.amountPaise,
        retainedPaise: params.retainedPaise,
        recalculatedPlatformFeePaise: booking.pricing.platformFeePaise || 0,
        gatewayFeePolicy: policy,
      });
      return { refund: refundDoc, success: true };
    }

    if (!refundDoc) {
      refundDoc = new this.refundModel({
        tenantId: booking.tenantId,
        bookingId: booking._id,
        paymentId: payment._id,
        amountPaise: params.refundPaise,
        status: RefundStatus.PENDING,
        sagaStep: 'INITIATED',
        reason: params.reason || `Cancelled by ${params.initiatedBy.toLowerCase()}`,
      });
      await refundDoc.save();

      await this.bookingModel.updateOne(
        { _id: booking._id },
        { $set: { refundId: refundDoc._id } },
        { bypassTenantGuard: true } as any,
      );
    }

    // 2. Locate associated Route transfer if any
    const transfer = await this.transferModel.findOne({ bookingId: booking._id }, null, {
      bypassTenantGuard: true,
    } as any);

    const isFullRefund = params.retainedPaise === 0;

    // 3. Handle Transfer Reversal (Cases A, B, C, D)
    if (transfer && transfer.status === TransferStatus.PROCESSED && transfer.gatewayTransferId) {
      refundDoc.sagaStep = 'REVERSING';
      await refundDoc.save();

      if (transfer.onHold) {
        // CASE A (Full Refund, On Hold) or CASE D (Owner cancel, On Hold)
        // CASE B (Partial Refund, On Hold)
        try {
          const revResult = await this.transferPort.reverseTransfer(transfer.gatewayTransferId, {
            reverseAll: isFullRefund,
            amountPaise: isFullRefund ? transfer.amountPaise : undefined,
            notes: {
              bookingId: booking._id.toString(),
              refundId: refundDoc._id.toString(),
              case: isFullRefund ? 'CASE_A' : 'CASE_B',
            },
          });

          transfer.reversedAmountPaise = isFullRefund
            ? transfer.amountPaise
            : revResult.amountPaise || transfer.amountPaise;
          if (transfer.reversedAmountPaise >= transfer.amountPaise) {
            transfer.status = TransferStatus.REVERSED;
          }
          await transfer.save();

          refundDoc.reversalId = revResult.reversalId;
          refundDoc.sagaStep = 'REVERSED';
          await refundDoc.save();

          // Case B: If partial refund, create replacement transfer for retained portion
          if (!isFullRefund && params.retainedPaise > 0) {
            try {
              // Create replacement transfer for retained portion
              const retainedBookingProxy = {
                ...booking.toObject(),
                pricing: {
                  ...booking.pricing,
                  totalPaise: params.retainedPaise,
                  platformFeePaise: booking.pricing.platformFeePaise,
                },
              };
              await this.transferService.createTransferForBooking(
                retainedBookingProxy,
                payment,
                tenant,
              );
            } catch (err: any) {
              this.logger.error(
                `Failed to create replacement transfer for retained amount in Case B: ${err.message}`,
              );
            }
          }
        } catch (err: any) {
          this.logger.error(
            `Failed to reverse on-hold transfer ${transfer.gatewayTransferId}: ${err.message}`,
          );
          refundDoc.error = {
            code: 'TRANSFER_REVERSAL_FAILED',
            message: err.message,
            at: new Date(),
          };
          await refundDoc.save();
          throw err;
        }
      } else {
        // CASE C: Transfer is already settled (on_hold = false)
        this.logger.warn(
          `Case C: Transfer ${transfer._id} already settled to linked account. Attempting reversal from account balance...`,
        );

        try {
          const revResult = await this.transferPort.reverseTransfer(transfer.gatewayTransferId, {
            reverseAll: isFullRefund,
            amountPaise: isFullRefund ? transfer.amountPaise : undefined,
            notes: {
              bookingId: booking._id.toString(),
              case: 'CASE_C_SETTLED_REVERSAL',
            },
          });

          transfer.reversedAmountPaise = isFullRefund
            ? transfer.amountPaise
            : revResult.amountPaise || transfer.amountPaise;
          if (transfer.reversedAmountPaise >= transfer.amountPaise) {
            transfer.status = TransferStatus.REVERSED;
          }
          await transfer.save();

          refundDoc.reversalId = revResult.reversalId;
          refundDoc.sagaStep = 'REVERSED';
          await refundDoc.save();
        } catch (err: any) {
          // Reversal failed (e.g. linked account has insufficient balance)
          this.logger.error(
            `Case C reversal failed for transfer ${transfer._id}: ${err.message}. Marking REFUND_BLOCKED_REVERSAL.`,
          );

          refundDoc.status = 'REFUND_BLOCKED_REVERSAL';
          refundDoc.sagaStep = 'BLOCKED';
          refundDoc.error = {
            code: 'REFUND_BLOCKED_REVERSAL',
            message: `Reversal from linked account failed: ${err.message}`,
            at: new Date(),
          };
          await refundDoc.save();

          return { refund: refundDoc, blocked: true, success: false };
        }
      }
    }

    // 4. Issue Gateway Refund to Player
    refundDoc.sagaStep = 'REFUNDING';
    await refundDoc.save();

    try {
      const gatewayRefund = await this.refundPort.createRefund({
        paymentId: payment.gatewayPaymentId,
        amountPaise: params.refundPaise,
        speed: 'normal',
        receipt: `ref_${booking.bookingCode}`,
        notes: {
          bookingId: booking._id.toString(),
          refundId: refundDoc._id.toString(),
        },
      });

      refundDoc.gatewayRefundId = gatewayRefund.refundId;
      refundDoc.arn = gatewayRefund.arn;

      // 5. Post to Double-Entry Ledger BEFORE marking refundDoc as PROCESSED
      await this.ledgerService.postRefund({
        tenantId: booking.tenantId.toString(),
        bookingId: booking._id.toString(),
        paymentId: payment._id.toString(),
        refundId: refundDoc._id.toString(),
        refundPaise: params.refundPaise,
        retainedPaise: params.retainedPaise,
        recalculatedPlatformFeePaise: booking.pricing.platformFeePaise || 0,
        gatewayFeePolicy: policy,
      });

      refundDoc.status = RefundStatus.PROCESSED;
      refundDoc.sagaStep = 'COMPLETED';
      refundDoc.error = undefined;
      await refundDoc.save();

      this.logger.log(
        `Refund saga completed successfully for booking ${booking._id}: refunded ${params.refundPaise} paise`,
      );

      return { refund: refundDoc, success: true };
    } catch (err: any) {
      this.logger.error(
        `Failed to execute gateway refund for payment ${payment.gatewayPaymentId}: ${err.message}`,
      );
      refundDoc.status = RefundStatus.FAILED;
      refundDoc.sagaStep = 'FAILED';
      refundDoc.error = {
        code: 'GATEWAY_REFUND_FAILED',
        message: err.message,
        at: new Date(),
      };
      await refundDoc.save();
      throw err;
    }
  }

  /**
   * Background Worker: Retries PENDING / deferred / FAILED / BLOCKED_REVERSAL refunds
   * so no customer cancellation refund or late-payment refund gets stranded after gateway outages.
   */
  async retryPendingAndBlockedRefunds(): Promise<{
    checked: number;
    succeeded: number;
    failed: number;
  }> {
    const candidates = await this.refundModel.find(
      {
        status: {
          $in: [
            RefundStatus.PENDING,
            RefundStatus.FAILED,
            RefundStatus.BLOCKED_REVERSAL,
            'REFUND_BLOCKED_REVERSAL',
          ],
        },
        createdAt: { $gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) },
      },
      null,
      { bypassTenantGuard: true } as any,
    );

    let succeeded = 0;
    let failed = 0;

    for (const r of candidates) {
      try {
        const booking: any = await this.bookingModel.findById(r.bookingId, null, {
          bypassTenantGuard: true,
        } as any);
        if (!booking || !r.amountPaise) continue;

        const retainedPaise = Math.max(0, (booking.pricing?.totalPaise || 0) - r.amountPaise);
        const res = await this.executeRefundSaga({
          bookingId: booking._id.toString(),
          refundPaise: r.amountPaise,
          retainedPaise,
          reason: r.reason || 'Automated refund retry',
          initiatedBy: 'ADMIN',
        });
        if (res.success) {
          succeeded++;
        } else {
          failed++;
        }
      } catch (err: any) {
        failed++;
        this.logger.warn(`Refund retry failed for refund ${r._id}: ${err.message}`);
      }
    }

    return { checked: candidates.length, succeeded, failed };
  }

  /**
   * Admin fallback: Forces refund from platform funds when Case C reversal is blocked.
   */
  async forceAdminRefund(bookingId: string, actor: string): Promise<RefundDocument> {
    const booking: any = await this.bookingModel.findById(bookingId, null, {
      bypassTenantGuard: true,
    } as any);
    if (!booking) {
      throw new NotFoundException('Booking not found');
    }

    const refundDoc: any = await this.refundModel.findOne(
      {
        tenantId: booking.tenantId,
        bookingId: booking._id,
      },
      null,
      { bypassTenantGuard: true } as any,
    );
    if (!refundDoc) {
      throw new NotFoundException('No refund record found for booking');
    }

    const payment = await this.paymentModel.findById(booking.paymentId, null, {
      bypassTenantGuard: true,
    } as any);
    if (!payment || !payment.gatewayPaymentId) {
      throw new BadRequestException('Payment record missing');
    }

    this.logger.warn(
      `Admin ${actor} executing FORCE REFUND for booking ${bookingId} from platform funds.`,
    );

    const gatewayRefund = await this.refundPort.createRefund({
      paymentId: payment.gatewayPaymentId,
      amountPaise: refundDoc.amountPaise,
      speed: 'normal',
      receipt: `force_${booking.bookingCode}`,
      notes: {
        bookingId: booking._id.toString(),
        forceRefundBy: actor,
      },
    });

    refundDoc.gatewayRefundId = gatewayRefund.refundId;
    refundDoc.status = RefundStatus.PROCESSED;
    refundDoc.sagaStep = 'FORCE_REFUNDED_PLATFORM';
    await refundDoc.save();

    // Ledger: Debit platform funds, credit player payment; record tenant receivable
    await this.ledgerService.postRefund({
      tenantId: booking.tenantId.toString(),
      bookingId: booking._id.toString(),
      paymentId: payment._id.toString(),
      refundId: refundDoc._id.toString(),
      refundPaise: refundDoc.amountPaise,
      retainedPaise: 0,
      recalculatedPlatformFeePaise: 0,
      gatewayFeePolicy: GatewayFeePolicy.OWNER_BEARS,
    });

    return refundDoc;
  }
}
