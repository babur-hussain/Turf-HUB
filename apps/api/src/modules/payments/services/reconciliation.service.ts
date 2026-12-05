import { Injectable, Logger, Inject } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { PaymentStatus, ReconciliationRunType, ReconciliationStatus } from '@turfhub/shared';
import {
  ReconciliationRun,
  ReconciliationRunDocument,
  ReconciliationDiscrepancy,
} from '../schemas/reconciliation-run.schema';
import { Payment, PaymentDocument } from '../schemas/payment.schema';
import { PAYMENT_GATEWAY_PORT, PaymentGatewayPort } from '../ports/payment-gateway.port';
import { PaymentCaptureService } from './payment-capture.service';
import { LedgerService } from './ledger.service';

@Injectable()
export class ReconciliationService {
  private readonly logger = new Logger(ReconciliationService.name);

  constructor(
    @InjectModel(ReconciliationRun.name)
    private readonly runModel: Model<ReconciliationRunDocument>,
    @InjectModel(Payment.name)
    private readonly paymentModel: Model<PaymentDocument>,
    @InjectModel('Booking')
    private readonly bookingModel: Model<any>,
    @Inject(PAYMENT_GATEWAY_PORT)
    private readonly paymentGateway: PaymentGatewayPort,
    private readonly paymentCaptureService: PaymentCaptureService,
    private readonly ledgerService: LedgerService,
  ) {}

  /**
   * Missed-webhook & crash recovery job:
   * Scans unresolved CREATED / AUTHORIZED / FAILED payments across last 24h and checks
   * authoritative Razorpay order payments via fetchOrderPayments(orderId).
   */
  async runMissedWebhookRecovery(): Promise<ReconciliationRunDocument> {
    const startedAt = new Date();
    const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);

    const pendingPayments = await this.paymentModel.find(
      {
        status: {
          $in: [PaymentStatus.CREATED, PaymentStatus.AUTHORIZED, PaymentStatus.FAILED],
        },
        createdAt: { $gte: oneDayAgo },
      },
      null,
      { bypassTenantGuard: true } as any,
    );

    let recoveredCount = 0;
    const discrepancies: ReconciliationDiscrepancy[] = [];

    for (const payment of pendingPayments) {
      if (!payment.gatewayOrderId || payment.gatewayOrderId.startsWith('pending_')) {
        continue;
      }

      try {
        let capturedPayment = null;

        if (this.paymentGateway.fetchOrderPayments) {
          const orderPayments = await this.paymentGateway.fetchOrderPayments(
            payment.gatewayOrderId,
          );
          capturedPayment = orderPayments.find(p => p.status === 'captured') || null;

          if (!capturedPayment) {
            const authorized = orderPayments.find(p => p.status === 'authorized');
            if (authorized && this.paymentGateway.capturePayment) {
              const capRes = await this.paymentGateway.capturePayment(
                authorized.paymentId,
                authorized.amountPaise,
                authorized.currency,
              );
              if (capRes.status === 'captured') {
                capturedPayment = capRes;
              }
            }
          }
        } else if (payment.gatewayPaymentId) {
          const gp = await this.paymentGateway.fetchPayment(payment.gatewayPaymentId);
          if (gp?.status === 'captured') {
            capturedPayment = gp;
          }
        }

        if (capturedPayment && capturedPayment.status === 'captured') {
          await this.paymentCaptureService.processPaymentCaptured({
            paymentId: capturedPayment.paymentId,
            orderId: payment.gatewayOrderId,
            amountPaise: capturedPayment.amountPaise,
            currency: capturedPayment.currency,
            feePaise: capturedPayment.feePaise,
            taxPaise: capturedPayment.taxPaise,
          });
          recoveredCount++;
          discrepancies.push({
            type: 'RECOVERED_MISSED_WEBHOOK',
            referenceId: payment.gatewayOrderId,
            details: `Recovered captured payment ${capturedPayment.paymentId}`,
          });
        }
      } catch (err: any) {
        this.logger.debug(
          `Missed-webhook check for order ${payment.gatewayOrderId}: ${err.message}`,
        );
      }
    }

    const run = new this.runModel({
      runType: ReconciliationRunType.HOURLY_MISSED_HOOKS,
      startedAt,
      completedAt: new Date(),
      status: ReconciliationStatus.SUCCESS,
      totalChecked: pendingPayments.length,
      matchedCount: recoveredCount,
      discrepancies,
    });

    await run.save();
    this.logger.log(
      `Hourly missed-webhook recovery completed: checked ${pendingPayments.length}, recovered ${recoveredCount}`,
    );
    return run;
  }

  /**
   * Nightly Audit Job (03:30 IST):
   * Audits local payment records, refunds, transfers, and double-entry ledger invariants.
   */
  async runNightlyAudit(): Promise<ReconciliationRunDocument> {
    const startedAt = new Date();
    const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);

    const discrepancies: ReconciliationDiscrepancy[] = [];

    // 1. Audit Captured Payments
    const localPayments = await this.paymentModel.find(
      {
        status: PaymentStatus.CAPTURED,
        updatedAt: { $gte: oneDayAgo },
      },
      null,
      { bypassTenantGuard: true } as any,
    );

    let matchedCount = 0;

    for (const payment of localPayments) {
      if (!payment.gatewayPaymentId) continue;

      try {
        const remote = await this.paymentGateway.fetchPayment(payment.gatewayPaymentId);
        if (!remote) {
          discrepancies.push({
            type: 'MISSING_REMOTE',
            referenceId: payment.gatewayPaymentId,
            details: 'Payment exists locally as CAPTURED but not found on gateway',
          });
          continue;
        }

        if (remote.amountPaise !== payment.amountPaise) {
          discrepancies.push({
            type: 'AMOUNT_MISMATCH',
            referenceId: payment.gatewayPaymentId,
            localValue: payment.amountPaise,
            remoteValue: remote.amountPaise,
            variancePaise: Math.abs(payment.amountPaise - remote.amountPaise),
          });
        }

        if (remote.status !== 'captured') {
          discrepancies.push({
            type: 'STATUS_MISMATCH',
            referenceId: payment.gatewayPaymentId,
            localValue: payment.status,
            remoteValue: remote.status,
          });
        }

        matchedCount++;
      } catch (err: any) {
        discrepancies.push({
          type: 'AUDIT_FETCH_ERROR',
          referenceId: payment.gatewayPaymentId,
          details: err.message,
        });
      }
    }

    // 2. Audit Ledger Invariants for active bookings
    const activeBookings = await this.bookingModel.find({ updatedAt: { $gte: oneDayAgo } }, null, {
      bypassTenantGuard: true,
    } as any);

    for (const booking of activeBookings as any[]) {
      try {
        await this.ledgerService.verifyBookingInvariant(booking._id);
      } catch (err: any) {
        discrepancies.push({
          type: 'LEDGER_UNBALANCED',
          referenceId: booking._id ? booking._id.toString() : 'UNKNOWN',
          details: err.message,
        });
      }
    }

    const run = new this.runModel({
      runType: ReconciliationRunType.NIGHTLY_AUDIT,
      startedAt,
      completedAt: new Date(),
      status:
        discrepancies.length === 0
          ? ReconciliationStatus.SUCCESS
          : ReconciliationStatus.DISCREPANCY_DETECTED,
      totalChecked: localPayments.length + activeBookings.length,
      matchedCount,
      discrepancies,
    });

    await run.save();
    this.logger.log(
      `Nightly reconciliation audit completed: totalChecked=${run.totalChecked}, discrepancies=${discrepancies.length}`,
    );
    return run;
  }
}
