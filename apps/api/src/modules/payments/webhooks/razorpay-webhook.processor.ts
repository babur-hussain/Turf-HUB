import { Injectable, Logger, Inject, Optional, forwardRef } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { TenantRepository } from '../../tenants/repositories/tenant.repository';
import { TenantRazorpayStatusChangedEvent } from '../../../common/events/tenant.events';
import {
  RazorpayOnboardingStatus,
  RefundStatus,
  TransferStatus,
  PaymentStatus,
} from '@turfhub/shared';
import { Payment, PaymentDocument } from '../schemas/payment.schema';
import { Transfer, TransferDocument } from '../schemas/transfer.schema';
import { Refund, RefundDocument } from '../schemas/refund.schema';
import { PaymentCaptureService } from '../services/payment-capture.service';
import { BookingService } from '../../bookings/services/booking.service';
import { LedgerService } from '../services/ledger.service';

export interface WebhookEventPayload {
  entity: string;
  account_id?: string;
  event: string;
  contains: string[];
  payload: {
    account?: {
      entity: {
        id: string;
        legal_business_name?: string;
        status: string;
        created_at?: number;
      };
    };
    payment?: {
      entity: {
        id: string;
        order_id: string;
        amount: number;
        currency: string;
        status: string;
        method: string;
        fee?: number;
        tax?: number;
        error_code?: string;
        error_description?: string;
      };
    };
    order?: {
      entity: {
        id: string;
        amount: number;
        amount_paid: number;
        status: string;
      };
    };
    transfer?: {
      entity: {
        id: string;
        payment_id: string;
        recipient: string;
        amount: number;
        currency: string;
        status: string;
        fees?: number;
        tax?: number;
        on_hold?: number | boolean;
      };
    };
    refund?: {
      entity: {
        id: string;
        payment_id: string;
        amount: number;
        status: string;
        error_code?: string;
        error_reason?: string;
        acquirer_data?: {
          arn?: string;
        };
      };
    };
    settlement?: {
      entity: {
        id: string;
        amount: number;
        status: string;
        fees?: number;
        tax?: number;
        utr?: string;
      };
    };
    dispute?: {
      entity: {
        id: string;
        payment_id: string;
        amount: number;
        currency: string;
        reason_code?: string;
        status: string;
      };
    };
    [key: string]: any;
  };
  created_at: number;
}

export type WebhookEventHandler = (payload: WebhookEventPayload) => Promise<void>;

@Injectable()
export class RazorpayWebhookProcessor {
  private readonly logger = new Logger(RazorpayWebhookProcessor.name);
  private readonly handlers = new Map<string, WebhookEventHandler>();

  constructor(
    private readonly tenantRepo: TenantRepository,
    private readonly eventEmitter: EventEmitter2,
    @InjectModel(Payment.name)
    private readonly paymentModel: Model<PaymentDocument>,
    @InjectModel(Transfer.name)
    private readonly transferModel: Model<TransferDocument>,
    @InjectModel(Refund.name)
    private readonly refundModel: Model<RefundDocument>,
    @InjectModel('Booking')
    private readonly bookingModel: Model<any>,
    private readonly ledgerService: LedgerService,
    @Optional()
    @Inject(forwardRef(() => PaymentCaptureService))
    private readonly paymentCaptureService?: PaymentCaptureService,
    @Optional()
    @Inject(forwardRef(() => BookingService))
    bookingService?: BookingService,
  ) {
    void bookingService;
    this.registerAccountLifecycleHandlers();
    this.registerPaymentLifecycleHandlers();
  }

  /**
   * Registers a handler for a specific Razorpay webhook event.
   */
  registerHandler(eventName: string, handler: WebhookEventHandler) {
    this.handlers.set(eventName, handler);
    this.logger.debug(`Registered webhook handler for event: ${eventName}`);
  }

  private registerAccountLifecycleHandlers() {
    const lifecycleEvents = [
      'account.under_review',
      'account.needs_clarification',
      'account.activated',
      'account.rejected',
      'account.suspended',
    ];

    for (const evt of lifecycleEvents) {
      this.registerHandler(evt, async payload => {
        await this.handleAccountLifecycleEvent(payload);
      });
    }
  }

  private registerPaymentLifecycleHandlers() {
    // 1. Payment Captured
    this.registerHandler('payment.captured', async payload => {
      const paymentEntity = payload.payload.payment?.entity;
      if (!paymentEntity || !this.paymentCaptureService) return;

      await this.paymentCaptureService.processPaymentCaptured({
        paymentId: paymentEntity.id,
        orderId: paymentEntity.order_id,
        amountPaise: paymentEntity.amount,
        currency: paymentEntity.currency,
        method: paymentEntity.method,
        feePaise: paymentEntity.fee,
        taxPaise: paymentEntity.tax,
        rawEvent: payload,
      });
    });

    // 2. Payment Authorized
    this.registerHandler('payment.authorized', async payload => {
      const paymentEntity = payload.payload.payment?.entity;
      this.logger.debug(`Payment ${paymentEntity?.id} authorized on gateway`);
    });

    // 3. Payment Failed
    // NOTE: Do NOT cancel the booking or release slot holds on a single failed attempt!
    // Players frequently retry UPI -> Card inside the same Razorpay order session before holdExpiresAt.
    this.registerHandler('payment.failed', async payload => {
      const paymentEntity = payload.payload.payment?.entity;
      if (!paymentEntity) return;

      this.logger.warn(
        `Payment ${paymentEntity.id} failed attempt for order ${paymentEntity.order_id}: ${paymentEntity.error_description}`,
      );

      const payment = await this.paymentModel.findOne(
        { gatewayOrderId: paymentEntity.order_id },
        null,
        { bypassTenantGuard: true } as any,
      );

      if (payment && payment.status !== PaymentStatus.CAPTURED) {
        await this.paymentModel.updateOne(
          { _id: payment._id },
          {
            $set: {
              mismatchDetails:
                `Last attempt failed: ${paymentEntity.error_code || ''} ${paymentEntity.error_description || 'Payment failed'}`.trim(),
            },
            $push: {
              rawEvents: {
                event: 'payment.failed',
                payload: {
                  paymentId: paymentEntity.id,
                  orderId: paymentEntity.order_id,
                  errorCode: paymentEntity.error_code,
                  errorDescription: paymentEntity.error_description,
                },
                receivedAt: new Date(),
              },
            },
          },
          { bypassTenantGuard: true } as any,
        );
      }
    });

    // 4. Order Paid
    this.registerHandler('order.paid', async payload => {
      const orderEntity = payload.payload.order?.entity;
      if (!orderEntity) return;

      const payment = await this.paymentModel.findOne({ gatewayOrderId: orderEntity.id }, null, {
        bypassTenantGuard: true,
      } as any);

      if (payment && payment.status !== PaymentStatus.CAPTURED && this.paymentCaptureService) {
        const paymentEntity = payload.payload.payment?.entity;
        if (paymentEntity?.id) {
          await this.paymentCaptureService.processPaymentCaptured({
            paymentId: paymentEntity.id,
            orderId: orderEntity.id,
            amountPaise: paymentEntity.amount,
            currency: paymentEntity.currency,
            rawEvent: payload,
          });
        }
      }
    });

    // 5. Refund Created / Processed / Failed
    this.registerHandler('refund.created', async payload => {
      await this.handleRefundEvent(payload, RefundStatus.PENDING);
    });

    this.registerHandler('refund.processed', async payload => {
      await this.handleRefundEvent(payload, RefundStatus.PROCESSED);
    });

    this.registerHandler('refund.failed', async payload => {
      await this.handleRefundEvent(payload, RefundStatus.FAILED);
    });

    // 6. Transfer Processed / Failed
    this.registerHandler('transfer.processed', async payload => {
      const trfEntity = payload.payload.transfer?.entity;
      if (!trfEntity) return;

      const transfer = await this.transferModel.findOne({ gatewayTransferId: trfEntity.id }, null, {
        bypassTenantGuard: true,
      } as any);

      if (transfer) {
        transfer.status = TransferStatus.PROCESSED;
        transfer.feesPaise = trfEntity.fees || transfer.feesPaise;
        transfer.taxPaise = trfEntity.tax || transfer.taxPaise;
        transfer.processedAt = new Date();
        await transfer.save();
      }
    });

    this.registerHandler('transfer.failed', async payload => {
      const trfEntity = payload.payload.transfer?.entity;
      if (!trfEntity) return;

      const transfer = await this.transferModel.findOne({ gatewayTransferId: trfEntity.id }, null, {
        bypassTenantGuard: true,
      } as any);

      if (transfer) {
        transfer.status = TransferStatus.FAILED;
        await transfer.save();

        await this.bookingModel.updateOne(
          { _id: transfer.bookingId },
          { $set: { transferReview: true } },
          { bypassTenantGuard: true } as any,
        );
      }
    });

    // 7. Settlement Processed
    this.registerHandler('settlement.processed', async payload => {
      const stlEntity = payload.payload.settlement?.entity;
      this.logger.log(
        `Settlement processed: ${stlEntity?.id} for ${stlEntity?.amount} paise (UTR: ${stlEntity?.utr})`,
      );
    });

    // 8. Disputes
    this.registerHandler('payment.dispute.created', async payload => {
      await this.handleDisputeEvent(payload, 'CREATED');
    });

    this.registerHandler('payment.dispute.won', async payload => {
      await this.handleDisputeEvent(payload, 'WON');
    });

    this.registerHandler('payment.dispute.lost', async payload => {
      await this.handleDisputeEvent(payload, 'LOST');
    });

    this.registerHandler('payment.dispute.closed', async payload => {
      await this.handleDisputeEvent(payload, 'CLOSED');
    });
  }

  private async handleRefundEvent(payload: WebhookEventPayload, status: RefundStatus) {
    const refundEntity = payload.payload.refund?.entity;
    if (!refundEntity) return;

    let refund = await this.refundModel.findOne({ gatewayRefundId: refundEntity.id }, null, {
      bypassTenantGuard: true,
    } as any);

    if (!refund && refundEntity.payment_id) {
      const payment = await this.paymentModel.findOne(
        { gatewayPaymentId: refundEntity.payment_id },
        null,
        { bypassTenantGuard: true } as any,
      );
      if (payment) {
        refund = await this.refundModel.findOne(
          {
            paymentId: payment._id,
            ...(refundEntity.amount ? { amountPaise: refundEntity.amount } : {}),
          },
          null,
          { bypassTenantGuard: true } as any,
        );
      }
    }

    if (refund) {
      refund.status = status;
      if (refundEntity.acquirer_data?.arn) {
        refund.arn = refundEntity.acquirer_data.arn;
      }
      refund.gatewayRefundId = refundEntity.id;
      if (status === RefundStatus.FAILED) {
        refund.sagaStep = 'GATEWAY_REFUND_FAILED';
        refund.error = {
          code: refundEntity.error_code || 'GATEWAY_REFUND_FAILED',
          message: refundEntity.error_reason || 'Refund failed at gateway; manual/retry required',
          at: new Date(),
        };
        this.logger.error(
          `ALERT: Refund ${refund._id} (${refundEntity.id}) FAILED on gateway: ${refund.error.message}`,
        );
      } else if (status === RefundStatus.PROCESSED) {
        refund.sagaStep = 'COMPLETED';
      }
      await refund.save();
      this.logger.log(`Refund ${refund._id} status updated to ${status}`);
    }
  }

  private async handleDisputeEvent(
    payload: WebhookEventPayload,
    outcome: 'CREATED' | 'WON' | 'LOST' | 'CLOSED',
  ) {
    const disputeEntity = payload.payload.dispute?.entity;
    if (!disputeEntity?.payment_id) return;

    const payment = await this.paymentModel.findOne(
      { gatewayPaymentId: disputeEntity.payment_id },
      null,
      { bypassTenantGuard: true } as any,
    );

    if (!payment) return;

    const booking: any = await this.bookingModel.findById(payment.bookingId, null, {
      bypassTenantGuard: true,
    } as any);

    if (!booking) return;

    if (outcome === 'CREATED') {
      await this.bookingModel.updateOne(
        { _id: booking._id },
        { $set: { disputed: true, transferReview: true } },
        { bypassTenantGuard: true } as any,
      );
      await this.ledgerService.postDisputeCreated({
        tenantId: booking.tenantId,
        bookingId: booking._id,
        paymentId: payment._id,
        amountPaise: disputeEntity.amount || booking.pricing.totalPaise,
      });
      this.logger.warn(`Dispute opened on booking ${booking._id}`);
    } else if (outcome === 'WON') {
      await this.bookingModel.updateOne({ _id: booking._id }, { $set: { disputed: false } }, {
        bypassTenantGuard: true,
      } as any);
      await this.ledgerService.postDisputeWon({
        tenantId: booking.tenantId,
        bookingId: booking._id,
        paymentId: payment._id,
        amountPaise: disputeEntity.amount || booking.pricing.totalPaise,
      });
      this.logger.log(`Dispute won on booking ${booking._id}`);
    } else if (outcome === 'LOST') {
      await this.bookingModel.updateOne(
        { _id: booking._id },
        { $set: { disputed: true, transferReview: true } },
        { bypassTenantGuard: true } as any,
      );
      await this.ledgerService.postDisputeLost({
        tenantId: booking.tenantId,
        bookingId: booking._id,
        paymentId: payment._id,
        amountPaise: disputeEntity.amount || booking.pricing.totalPaise,
      });
      this.logger.warn(`Dispute lost on booking ${booking._id}`);
    }
  }

  /**
   * Processes a verified Razorpay webhook event.
   */
  async processEvent(payload: WebhookEventPayload): Promise<void> {
    const handler = this.handlers.get(payload.event);
    if (!handler) {
      this.logger.debug(`Unhandled Razorpay webhook event '${payload.event}' ignored`);
      return;
    }

    await handler(payload);
  }

  private async handleAccountLifecycleEvent(payload: WebhookEventPayload): Promise<void> {
    const accountEntity = payload.payload.account?.entity;
    const accountId = accountEntity?.id || payload.account_id;

    if (!accountId) {
      this.logger.warn(`Account lifecycle event '${payload.event}' missing account ID in payload`);
      return;
    }

    const tenant = await this.tenantRepo.findByLinkedAccountId(accountId);
    if (!tenant) {
      this.logger.warn(`Tenant not found for Razorpay linked account ID: ${accountId}`);
      return;
    }

    const previousStatus =
      tenant.razorpay?.onboardingStatus || RazorpayOnboardingStatus.NOT_STARTED;
    let targetStatus: RazorpayOnboardingStatus;

    switch (payload.event) {
      case 'account.activated':
        targetStatus = RazorpayOnboardingStatus.ACTIVATED;
        break;
      case 'account.under_review':
        targetStatus = RazorpayOnboardingStatus.UNDER_REVIEW;
        break;
      case 'account.needs_clarification':
        targetStatus = RazorpayOnboardingStatus.NEEDS_CLARIFICATION;
        break;
      case 'account.rejected':
        targetStatus = RazorpayOnboardingStatus.REJECTED;
        break;
      case 'account.suspended':
        targetStatus = RazorpayOnboardingStatus.SUSPENDED;
        break;
      default:
        targetStatus = RazorpayOnboardingStatus.UNDER_REVIEW;
    }

    if (
      previousStatus === RazorpayOnboardingStatus.ACTIVATED &&
      (targetStatus === RazorpayOnboardingStatus.UNDER_REVIEW ||
        targetStatus === RazorpayOnboardingStatus.NEEDS_CLARIFICATION)
    ) {
      this.logger.warn(
        `Ignoring out-of-order event '${payload.event}' for already ACTIVATED account ${accountId}`,
      );
      return;
    }

    const activatedAt =
      targetStatus === RazorpayOnboardingStatus.ACTIVATED ? new Date() : undefined;
    await this.tenantRepo.updateRazorpayStatus(tenant.id, targetStatus, activatedAt);

    this.eventEmitter.emit(
      'tenant.razorpayStatusChanged',
      new TenantRazorpayStatusChangedEvent(tenant.id, accountId, previousStatus, targetStatus),
    );

    this.logger.log(
      `Tenant ${tenant.id} (${tenant.businessName}) Razorpay Route status transitioned: ${previousStatus} -> ${targetStatus}`,
    );
  }
}
