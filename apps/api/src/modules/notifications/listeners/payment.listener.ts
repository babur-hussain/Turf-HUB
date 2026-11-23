import { Injectable } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { NotificationService } from '../services/notification.service';
import { AlertService } from '../services/alert.service';
import { NotificationPriority } from '@turfhub/shared';

@Injectable()
export class PaymentNotificationListener {
  constructor(
    private readonly notificationService: NotificationService,
    private readonly alertService: AlertService,
  ) {}

  @OnEvent('payout.released')
  async handlePayoutReleased(event: {
    tenantId: string;
    amountPaise: number;
    bookingCode: string;
  }) {
    const amountRupees = ((event.amountPaise || 0) / 100).toFixed(2);
    await this.notificationService.dispatch({
      eventKey: 'payout.released',
      recipientTenant: { tenantId: event.tenantId },
      templateKey: 'payout_released',
      dedupeKey: `notif_pay_rel_${event.bookingCode}`,
      priority: NotificationPriority.NORMAL,
      data: {
        tenantId: event.tenantId,
        amountRupees,
        bookingCode: event.bookingCode,
      },
    });
  }

  @OnEvent('payout.failed')
  async handlePayoutFailed(event: {
    tenantId: string;
    amountPaise: number;
    bookingCode: string;
    reason: string;
  }) {
    const amountRupees = ((event.amountPaise || 0) / 100).toFixed(2);
    // 1. Notify Owner
    await this.notificationService.dispatch({
      eventKey: 'payout.failed',
      recipientTenant: { tenantId: event.tenantId },
      templateKey: 'payout_failed',
      dedupeKey: `notif_pay_fail_${event.bookingCode}`,
      priority: NotificationPriority.CRITICAL,
      data: {
        tenantId: event.tenantId,
        amountRupees,
        bookingCode: event.bookingCode,
        reason: event.reason,
      },
    });

    // 2. Alert Admin
    await this.alertService.triggerAdminAlert(
      `payout_failed_${event.tenantId}`,
      `Payout Transfer Failed: #${event.bookingCode}`,
      `Tenant: ${event.tenantId}\nAmount: ₹${amountRupees}\nReason: ${event.reason}`,
    );
  }

  @OnEvent('payment.mismatch')
  async handlePaymentMismatch(event: {
    orderId: string;
    expectedPaise: number;
    receivedPaise: number;
    paymentId: string;
  }) {
    await this.alertService.triggerAdminAlert(
      `pay_mismatch_${event.orderId}`,
      `Payment Amount Mismatch Detected: ${event.orderId}`,
      `Order: ${event.orderId}\nPayment: ${event.paymentId}\nExpected: ₹${event.expectedPaise / 100}\nReceived: ₹${event.receivedPaise / 100}`,
    );
  }

  @OnEvent('refund.blockedReversal')
  async handleRefundBlocked(event: {
    bookingId: string;
    bookingCode: string;
    tenantId: string;
    amountPaise: number;
  }) {
    await this.alertService.triggerAdminAlert(
      `refund_blocked_${event.bookingId}`,
      `Refund Blocked by Failed Reversal: #${event.bookingCode}`,
      `Booking: ${event.bookingCode} (${event.bookingId})\nTenant: ${event.tenantId}\nAmount: ₹${event.amountPaise / 100}\nAction needed: Admin force refund`,
    );
  }

  @OnEvent('reconciliation.discrepancy')
  async handleReconciliationDiscrepancy(event: {
    runId: string;
    discrepanciesCount: number;
    details: string;
  }) {
    await this.alertService.triggerAdminAlert(
      `recon_discrepancy_${event.runId}`,
      `Financial Reconciliation Discrepancy Found (${event.discrepanciesCount})`,
      `Run ID: ${event.runId}\nDetails:\n${event.details}`,
    );
  }
}
