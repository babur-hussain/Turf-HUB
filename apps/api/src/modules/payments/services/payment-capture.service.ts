import { Injectable, Logger, Inject, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { ConfigService } from '@nestjs/config';
import { BookingStatus, PaymentStatus, PlatformFeeGstMode, SlotStatus } from '@turfhub/shared';
import { Payment, PaymentDocument } from '../schemas/payment.schema';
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
  ) {}

  /**
   * Processes a captured payment (from webhook or client sync endpoint).
   * Verified, idempotent, and handles mismatches, duplicates, and late payments.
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
    const gatewayPayment = await this.paymentGateway.fetchPayment(params.paymentId);
    if (!gatewayPayment) {
      throw new NotFoundException({
        code: 'GATEWAY_PAYMENT_NOT_FOUND',
        message: `Payment ${params.paymentId} not found on gateway`,
      });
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
      this.logger.warn(
        `DUPLICATE PAYMENT DETECTED for booking ${booking._id}: initial payment was ${payment.gatewayPaymentId}, duplicate is ${gatewayPayment.paymentId}. Auto-refunding 100%.`,
      );

      await this.refundPort.createRefund({
        paymentId: gatewayPayment.paymentId,
        amountPaise: gatewayPayment.amountPaise,
        receipt: `dup_${booking.bookingCode}`,
        notes: {
          reason: 'DUPLICATE_PAYMENT',
          bookingId: booking._id.toString(),
          originalPaymentId: payment.gatewayPaymentId,
        },
      });

      // Track duplicate payment record
      await this.paymentModel.create({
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

      return { success: true, duplicateRefunded: true };
    }

    // 4. Idempotency Check: already confirmed with this payment
    if (
      booking.status === BookingStatus.CONFIRMED &&
      payment.status === PaymentStatus.CAPTURED &&
      payment.gatewayPaymentId === gatewayPayment.paymentId
    ) {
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

    // 6. Late Payment Handling (Payment captured after hold expired)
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
        // Slots taken by someone else -> Issue 100% refund immediately
        this.logger.warn(
          `Slots taken for late payment on booking ${booking._id}. Issuing immediate 100% refund.`,
        );

        await this.refundPort.createRefund({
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
        payment.capturedAt = gatewayPayment.capturedAt;
        await payment.save();

        return { success: true, latePaymentRefunded: true };
      }

      this.logger.log(
        `Slots still available for late payment on booking ${booking._id}. Recovering booking...`,
      );
    }

    // 7. Confirm Booking & Update Payment
    await this.bookingService.confirmBookingFromPayment(booking._id.toString(), {
      paymentId: gatewayPayment.paymentId,
      method: gatewayPayment.method,
    });

    // Update payment record details
    payment.gatewayPaymentId = gatewayPayment.paymentId;
    payment.status = PaymentStatus.CAPTURED;
    payment.method = gatewayPayment.method;
    payment.feePaise = gatewayPayment.feePaise || 0;
    payment.taxPaise = gatewayPayment.taxPaise || 0;
    payment.capturedAt = gatewayPayment.capturedAt || new Date();
    await payment.save();

    // Reload booking to get confirmed status
    const confirmedBooking: any = await this.bookingModel.findById(booking._id, null, {
      bypassTenantGuard: true,
    } as any);

    // 8. Platform Fee GST Split
    const gstMode =
      this.configService.get<PlatformFeeGstMode>('PLATFORM_FEE_GST_MODE') ||
      PlatformFeeGstMode.INCLUSIVE;
    const gstRateBps = this.configService.get<number>('GST_RATE_BPS') || 1800;
    const platformFeePaise = confirmedBooking.pricing?.platformFeePaise || 0;

    const { taxableValuePaise, gstPaise } = calculatePlatformFeeSplit(
      platformFeePaise,
      gstMode,
      gstRateBps,
    );

    // 9. Post to Double-Entry Money Ledger
    await this.ledgerService.postPaymentCapture({
      tenantId: confirmedBooking.tenantId.toString(),
      bookingId: confirmedBooking._id.toString(),
      paymentId: payment._id.toString(),
      totalPaise: confirmedBooking.pricing.totalPaise,
      platformFeePaise,
      taxablePlatformFeePaise: taxableValuePaise,
      platformFeeGstPaise: gstPaise,
      gatewayFeePaise: (payment.feePaise || 0) + (payment.taxPaise || 0),
      gstMode,
    });

    // 10. Route Split Transfer to Owner
    const tenant = await this.tenantModel.findById(confirmedBooking.tenantId);
    if (tenant) {
      await this.transferService.createTransferForBooking(confirmedBooking, payment, tenant);
    }

    return {
      success: true,
      bookingId: confirmedBooking._id.toString(),
      paymentId: payment._id.toString(),
    };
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
