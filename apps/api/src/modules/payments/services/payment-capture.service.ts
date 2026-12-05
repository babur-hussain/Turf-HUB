import { Injectable, Logger, Inject, NotFoundException, Optional } from '@nestjs/common';
import { InjectModel, getConnectionToken } from '@nestjs/mongoose';
import { Connection, Model, Types } from 'mongoose';
import { ConfigService } from '@nestjs/config';
import {
  BookingStatus,
  PaymentStatus,
  PlatformFeeGstMode,
  RefundStatus,
  SlotStatus,
} from '@turfhub/shared';
import { Payment, PaymentDocument } from '../schemas/payment.schema';
import { Refund, RefundDocument } from '../schemas/refund.schema';
import {
  PAYMENT_GATEWAY_PORT,
  PaymentGatewayPort,
  REFUND_PORT,
  RefundPort,
} from '../ports/payment-gateway.port';
import { BookingService } from '../../bookings/services/booking.service';
import { LedgerService } from './ledger.service';
import { TransferService } from './transfer.service';
import { calculatePlatformFeeSplit } from '../utils/payment-math.helper';
import { Slot, SlotDocument } from '../../availability/schemas/slot.schema';
import { Booking } from '../../bookings/schemas/booking.schema';
import { Tenant } from '../../tenants/schemas/tenant.schema';
import { withTransaction } from '../../../database/database.module';

export interface ProcessPaymentCapturedParams {
  paymentId: string;
  orderId?: string;
  amountPaise?: number;
  currency?: string;
  method?: string;
  feePaise?: number;
  taxPaise?: number;
  rawEvent?: any;
}

@Injectable()
export class PaymentCaptureService {
  private readonly logger = new Logger(PaymentCaptureService.name);

  constructor(
    @InjectModel(Payment.name)
    private readonly paymentModel: Model<PaymentDocument>,
    @InjectModel(Booking.name)
    private readonly bookingModel: Model<any>,
    @InjectModel(Tenant.name)
    private readonly tenantModel: Model<any>,
    @InjectModel(Slot.name)
    private readonly slotModel: Model<SlotDocument>,
    @Inject(PAYMENT_GATEWAY_PORT)
    private readonly paymentGateway: PaymentGatewayPort,
    @Inject(REFUND_PORT)
    private readonly refundPort: RefundPort,
    private readonly bookingService: BookingService,
    private readonly ledgerService: LedgerService,
    private readonly transferService: TransferService,
    private readonly configService: ConfigService,
    @Optional()
    @InjectModel(Refund.name)
    private readonly refundModel?: Model<RefundDocument>,
    @Optional()
    @Inject(getConnectionToken())
    private readonly connection?: Connection,
  ) {}

  /**
   * Processes a captured payment (from webhook, recovery job, or verified client sync).
   * Never confirms a booking unless Razorpay confirms status === 'captured' with exact amount & INR currency.
   */
  async processPaymentCaptured(params: ProcessPaymentCapturedParams): Promise<{
    success: boolean;
    bookingId?: string;
    paymentId?: string;
    duplicateRefunded?: boolean;
    mismatch?: boolean;
    latePaymentRefunded?: boolean;
  }> {
    // 1. Fetch source of truth from gateway
    let gatewayPayment = await this.paymentGateway.fetchPayment(params.paymentId);
    if (!gatewayPayment) {
      throw new NotFoundException({
        code: 'GATEWAY_PAYMENT_NOT_FOUND',
        message: `Payment ${params.paymentId} not found on gateway`,
      });
    }

    // Never proceed with non-captured payments (attempt capture only if still 'authorized')
    if (gatewayPayment.status === 'authorized' && this.paymentGateway.capturePayment) {
      gatewayPayment = await this.paymentGateway.capturePayment(
        gatewayPayment.paymentId,
        gatewayPayment.amountPaise,
        gatewayPayment.currency || 'INR',
      );
    }

    if (gatewayPayment.status !== 'captured') {
      this.logger.warn(
        `Refusing capture processing for ${params.paymentId}: gateway status is '${gatewayPayment.status}' (expected 'captured').`,
      );
      return { success: false };
    }

    const orderId = gatewayPayment.orderId || params.orderId;
    if (!orderId) {
      this.logger.error(`Captured payment ${params.paymentId} has no associated orderId`);
      return { success: false };
    }

    // 2. Locate local Payment and Booking
    const payment = await this.paymentModel.findOne({ gatewayOrderId: orderId }, null, {
      bypassTenantGuard: true,
    } as any);
    if (!payment) {
      this.logger.warn(`No payment found for gatewayOrderId: ${orderId}`);
      return { success: false };
    }

    const booking: any = await this.bookingModel.findById(payment.bookingId, null, {
      bypassTenantGuard: true,
    } as any);
    if (!booking) {
      this.logger.error(`Booking ${payment.bookingId} not found for payment ${payment._id}`);
      return { success: false };
    }

    // Append raw event if provided
    if (params.rawEvent) {
      await this.paymentModel.updateOne(
        { _id: payment._id },
        {
          $push: {
            rawEvents: {
              event: params.rawEvent.event || 'payment.captured',
              payload: this.sanitizePayload(params.rawEvent),
              receivedAt: new Date(),
            },
          },
        },
        { bypassTenantGuard: true } as any,
      );
    }

    // 3. Duplicate Payment Detection (player paid twice for same order)
    if (
      booking.status === BookingStatus.CONFIRMED &&
      payment.status === PaymentStatus.CAPTURED &&
      payment.gatewayPaymentId &&
      payment.gatewayPaymentId !== gatewayPayment.paymentId
    ) {
      // Idempotency guard against retried duplicate-payment webhooks
      const existingDup = await this.paymentModel.findOne(
        { gatewayPaymentId: gatewayPayment.paymentId },
        null,
        { bypassTenantGuard: true } as any,
      );
      if (existingDup) {
        return { success: true, duplicateRefunded: true };
      }

      this.logger.warn(
        `DUPLICATE PAYMENT DETECTED for booking ${booking._id}: initial payment was ${payment.gatewayPaymentId}, duplicate is ${gatewayPayment.paymentId}. Auto-refunding 100%.`,
      );

      const dupRefundRes = await this.refundPort.createRefund({
        paymentId: gatewayPayment.paymentId,
        amountPaise: gatewayPayment.amountPaise,
        receipt: `dup_${booking.bookingCode}_${gatewayPayment.paymentId.slice(-6)}`,
        notes: {
          reason: 'DUPLICATE_PAYMENT',
          bookingId: booking._id.toString(),
          originalPaymentId: payment.gatewayPaymentId,
        },
      });

      const dupPayment = await this.paymentModel.create({
        tenantId: payment.tenantId,
        bookingId: payment.bookingId,
        userId: payment.userId,
        gateway: payment.gateway,
        gatewayOrderId: `${payment.gatewayOrderId}_dup_${gatewayPayment.paymentId}`,
        gatewayPaymentId: gatewayPayment.paymentId,
        amountPaise: gatewayPayment.amountPaise,
        status: PaymentStatus.REFUNDED,
        method: gatewayPayment.method,
        feePaise: gatewayPayment.feePaise || 0,
        taxPaise: gatewayPayment.taxPaise || 0,
        duplicateRefunded: true,
        capturedAt: gatewayPayment.capturedAt,
      });

      let dupRefundDocId: Types.ObjectId | undefined;
      if (this.refundModel) {
        const dupRefundDoc = await this.refundModel.create({
          tenantId: payment.tenantId,
          bookingId: payment.bookingId,
          paymentId: dupPayment._id,
          gatewayRefundId: dupRefundRes.refundId,
          amountPaise: gatewayPayment.amountPaise,
          status: RefundStatus.PROCESSED,
          sagaStep: 'DUPLICATE_PAYMENT_REFUNDED',
          reason: 'DUPLICATE_PAYMENT',
        });
        dupRefundDocId = dupRefundDoc._id as Types.ObjectId;
      }

      await this.ledgerService.postRefund({
        tenantId: booking.tenantId.toString(),
        bookingId: booking._id.toString(),
        paymentId: dupPayment._id.toString(),
        refundId: dupRefundDocId?.toString(),
        refundPaise: gatewayPayment.amountPaise,
        retainedPaise: 0,
        recalculatedPlatformFeePaise: 0,
      });

      return { success: true, duplicateRefunded: true };
    }

    // 4. Idempotency Check: already confirmed with this payment — repair any missed ledger/transfer after crash
    if (
      booking.status === BookingStatus.CONFIRMED &&
      payment.status === PaymentStatus.CAPTURED &&
      payment.gatewayPaymentId === gatewayPayment.paymentId
    ) {
      await this.ensureCapturePostProcessing(booking, payment);
      this.logger.debug(
        `Payment ${gatewayPayment.paymentId} for booking ${booking._id} already confirmed (idempotent)`,
      );
      return {
        success: true,
        bookingId: booking._id.toString(),
        paymentId: payment._id.toString(),
      };
    }

    // 5. Amount & Currency Mismatch Validation
    const expectedAmountPaise = booking.pricing?.totalPaise || 0;
    if (gatewayPayment.amountPaise !== expectedAmountPaise || gatewayPayment.currency !== 'INR') {
      this.logger.error(
        `PAYMENT MISMATCH for booking ${booking._id}: expected ${expectedAmountPaise} INR, got ${gatewayPayment.amountPaise} ${gatewayPayment.currency}`,
      );

      payment.paymentMismatch = true;
      payment.mismatchDetails = `Amount/currency mismatch: expected ${expectedAmountPaise} INR, got ${gatewayPayment.amountPaise} ${gatewayPayment.currency}`;
      payment.gatewayPaymentId = gatewayPayment.paymentId;
      payment.method = gatewayPayment.method;
      payment.feePaise = gatewayPayment.feePaise || 0;
      payment.taxPaise = gatewayPayment.taxPaise || 0;
      payment.status = PaymentStatus.FAILED;
      await payment.save();

      await this.bookingModel.updateOne({ _id: booking._id }, { $set: { paymentMismatch: true } }, {
        bypassTenantGuard: true,
      } as any);

      return { success: false, mismatch: true };
    }

    // 6. Late Payment Handling (Payment captured after hold expired or user cancelled)
    if (booking.status === BookingStatus.EXPIRED || booking.status === BookingStatus.CANCELLED) {
      this.logger.warn(
        `Late payment arrived for booking ${booking._id} with status ${booking.status}. Checking slot availability...`,
      );

      const slots = await this.slotModel.find({ _id: { $in: booking.slotIds } }, null, {
        bypassTenantGuard: true,
      } as any);

      const slotsAvailable =
        slots.length === booking.slotIds.length &&
        slots.every(
          s =>
            s.status === SlotStatus.AVAILABLE ||
            (s.status === SlotStatus.HELD && s.heldByUserId?.equals(booking.userId)),
        );

      if (!slotsAvailable) {
        // Slots taken by someone else -> Issue 100% refund immediately with full audit + ledger
        this.logger.warn(
          `Slots taken for late payment on booking ${booking._id}. Issuing immediate 100% refund.`,
        );

        const lateRefundRes = await this.refundPort.createRefund({
          paymentId: gatewayPayment.paymentId,
          amountPaise: gatewayPayment.amountPaise,
          receipt: `late_${booking.bookingCode}`,
          notes: {
            reason: 'LATE_PAYMENT_SLOT_UNAVAILABLE',
            bookingId: booking._id.toString(),
          },
        });

        payment.gatewayPaymentId = gatewayPayment.paymentId;
        payment.status = PaymentStatus.REFUNDED;
        payment.method = gatewayPayment.method;
        payment.feePaise = gatewayPayment.feePaise || 0;
        payment.taxPaise = gatewayPayment.taxPaise || 0;
        payment.capturedAt = gatewayPayment.capturedAt || new Date();
        await payment.save();

        let lateRefundId: Types.ObjectId | undefined;
        if (this.refundModel) {
          const existingLateRefund = await this.refundModel.findOne(
            { bookingId: booking._id, paymentId: payment._id },
            null,
            { bypassTenantGuard: true } as any,
          );
          if (existingLateRefund) {
            existingLateRefund.gatewayRefundId = lateRefundRes.refundId;
            existingLateRefund.status = RefundStatus.PROCESSED;
            existingLateRefund.sagaStep = 'LATE_PAYMENT_REFUNDED';
            await existingLateRefund.save();
            lateRefundId = existingLateRefund._id as Types.ObjectId;
          } else {
            const refundDoc = await this.refundModel.create({
              tenantId: payment.tenantId,
              bookingId: booking._id,
              paymentId: payment._id,
              gatewayRefundId: lateRefundRes.refundId,
              amountPaise: gatewayPayment.amountPaise,
              status: RefundStatus.PROCESSED,
              sagaStep: 'LATE_PAYMENT_REFUNDED',
              reason: 'LATE_PAYMENT_SLOT_UNAVAILABLE',
            });
            lateRefundId = refundDoc._id as Types.ObjectId;
          }
        }

        await this.bookingModel.updateOne(
          { _id: booking._id },
          {
            $set: {
              ...(lateRefundId ? { refundId: lateRefundId } : {}),
              cancellation: {
                by: 'SYSTEM',
                reason: 'LATE_PAYMENT_SLOT_UNAVAILABLE',
                refundPaise: gatewayPayment.amountPaise,
                at: new Date(),
              },
            },
          },
          { bypassTenantGuard: true } as any,
        );

        await this.ledgerService.postRefund({
          tenantId: booking.tenantId.toString(),
          bookingId: booking._id.toString(),
          paymentId: payment._id.toString(),
          refundId: lateRefundId?.toString(),
          refundPaise: gatewayPayment.amountPaise,
          retainedPaise: 0,
          recalculatedPlatformFeePaise: 0,
        });

        return { success: true, latePaymentRefunded: true };
      }

      this.logger.log(
        `Slots still available for late payment on booking ${booking._id}. Recovering booking...`,
      );
    }

    // 7. Confirm Booking + Update Payment + Post Ledger atomically
    await this.bookingService.confirmBookingFromPayment(booking._id.toString(), {
      paymentId: gatewayPayment.paymentId,
      method: gatewayPayment.method,
    });

    const persistPaymentAndLedger = async (session?: any) => {
      await this.paymentModel.updateOne(
        { _id: payment._id },
        {
          $set: {
            gatewayPaymentId: gatewayPayment.paymentId,
            status: PaymentStatus.CAPTURED,
            method: gatewayPayment.method,
            feePaise: gatewayPayment.feePaise || 0,
            taxPaise: gatewayPayment.taxPaise || 0,
            capturedAt: gatewayPayment.capturedAt || new Date(),
          },
        },
        { session, bypassTenantGuard: true } as any,
      );

      const confirmedBooking: any = await this.bookingModel.findById(booking._id, null, {
        session,
        bypassTenantGuard: true,
      } as any);
      const freshPayment = await this.paymentModel.findById(payment._id, null, {
        session,
        bypassTenantGuard: true,
      } as any);

      await this.ensureLedgerPosted(confirmedBooking, freshPayment!, session);
      return { confirmedBooking, freshPayment: freshPayment! };
    };

    const { confirmedBooking, freshPayment } = this.connection
      ? await withTransaction(this.connection, persistPaymentAndLedger)
      : await persistPaymentAndLedger();

    // 8. Route Split Transfer to Owner (non-blocking failure: retry worker handles parked/failed transfers)
    try {
      const tenant = await this.tenantModel.findById(confirmedBooking.tenantId, null, {
        bypassTenantGuard: true,
      } as any);
      if (tenant) {
        await this.transferService.createTransferForBooking(confirmedBooking, freshPayment, tenant);
      }
    } catch (transferErr: any) {
      this.logger.error(
        `Post-capture transfer creation failed for booking ${confirmedBooking._id} (payment is confirmed; recovery worker will retry): ${transferErr.message}`,
      );
    }

    return {
      success: true,
      bookingId: confirmedBooking._id.toString(),
      paymentId: payment._id.toString(),
    };
  }

  private async ensureLedgerPosted(booking: any, payment: any, session?: any): Promise<void> {
    const gstMode =
      this.configService.get<PlatformFeeGstMode>('PLATFORM_FEE_GST_MODE') ||
      PlatformFeeGstMode.INCLUSIVE;
    const gstRateBps = this.configService.get<number>('GST_RATE_BPS') || 1800;
    const platformFeePaise = booking.pricing?.platformFeePaise || 0;

    const { taxableValuePaise, gstPaise } = calculatePlatformFeeSplit(
      platformFeePaise,
      gstMode,
      gstRateBps,
    );

    await this.ledgerService.postPaymentCapture({
      tenantId: booking.tenantId.toString(),
      bookingId: booking._id.toString(),
      paymentId: payment._id.toString(),
      totalPaise: booking.pricing.totalPaise,
      platformFeePaise,
      taxablePlatformFeePaise: taxableValuePaise,
      platformFeeGstPaise: gstPaise,
      gatewayFeePaise: (payment.feePaise || 0) + (payment.taxPaise || 0),
      gstMode,
      session,
    });
  }

  private async ensureCapturePostProcessing(booking: any, payment: any): Promise<void> {
    try {
      await this.ensureLedgerPosted(booking, payment);
      if (!booking.transferId) {
        const tenant = await this.tenantModel.findById(booking.tenantId, null, {
          bypassTenantGuard: true,
        } as any);
        if (tenant) {
          await this.transferService.createTransferForBooking(booking, payment, tenant);
        }
      }
    } catch (err: any) {
      this.logger.warn(
        `ensureCapturePostProcessing error for booking ${booking._id}: ${err.message}`,
      );
    }
  }

  private sanitizePayload(payload: any): any {
    if (!payload || typeof payload !== 'object') return payload;
    const sanitized = JSON.parse(JSON.stringify(payload));

    // Strip sensitive PII fields (card number, vpa, cvv, etc.)
    const strip = (obj: any) => {
      if (!obj || typeof obj !== 'object') return;
      for (const key of Object.keys(obj)) {
        if (/card|pan|account_number|vpa|cvv|password/i.test(key)) {
          if (typeof obj[key] === 'string' && obj[key].length > 4) {
            obj[key] = `***${obj[key].slice(-4)}`;
          } else {
            obj[key] = '***REDACTED***';
          }
        } else if (typeof obj[key] === 'object') {
          strip(obj[key]);
        }
      }
    };
    strip(sanitized);
    return sanitized;
  }
}
