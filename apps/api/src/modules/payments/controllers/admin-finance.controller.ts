import {
  Controller,
  Get,
  Post,
  Param,
  Query,
  Req,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Roles } from '../../../common/decorators/roles.decorator';
import { UserRole, TransferStatus, PaymentStatus } from '@turfhub/shared';
import { Payment, PaymentDocument } from '../schemas/payment.schema';
import { Transfer, TransferDocument } from '../schemas/transfer.schema';
import { Refund, RefundDocument } from '../schemas/refund.schema';
import { ReconciliationRun, ReconciliationRunDocument } from '../schemas/reconciliation-run.schema';
import { TransferService } from '../services/transfer.service';
import { PaymentCaptureService } from '../services/payment-capture.service';
import { RefundSagaService } from '../services/refund-saga.service';
import { ReconciliationService } from '../services/reconciliation.service';
import { PAYMENT_GATEWAY_PORT, PaymentGatewayPort } from '../ports/payment-gateway.port';
import { Inject } from '@nestjs/common';

@ApiTags('Admin Finance')
@ApiBearerAuth('firebase-auth')
@Roles(UserRole.ADMIN)
@Controller('admin')
export class AdminFinanceController {
  constructor(
    @InjectModel(Payment.name)
    private readonly paymentModel: Model<PaymentDocument>,
    @InjectModel(Transfer.name)
    private readonly transferModel: Model<TransferDocument>,
    @InjectModel(Refund.name)
    private readonly refundModel: Model<RefundDocument>,
    @InjectModel(ReconciliationRun.name)
    private readonly runModel: Model<ReconciliationRunDocument>,
    @InjectModel('Booking')
    private readonly bookingModel: Model<any>,
    @InjectModel('Tenant')
    private readonly tenantModel: Model<any>,
    private readonly transferService: TransferService,
    private readonly paymentCaptureService: PaymentCaptureService,
    private readonly refundSagaService: RefundSagaService,
    private readonly reconciliationService: ReconciliationService,
    @Inject(PAYMENT_GATEWAY_PORT)
    private readonly paymentGateway: PaymentGatewayPort,
  ) {}

  @Get('payments')
  @ApiOperation({ summary: 'List payments across all tenants with filters (Admin only)' })
  async listPayments(
    @Query('status') status?: PaymentStatus,
    @Query('tenantId') tenantId?: string,
    @Query('page') page = '1',
    @Query('limit') limit = '50',
  ) {
    const filter: Record<string, any> = {};
    if (status) filter.status = status;
    if (tenantId) filter.tenantId = new Types.ObjectId(tenantId);

    const p = Math.max(1, parseInt(page, 10));
    const l = Math.min(100, Math.max(1, parseInt(limit, 10)));

    const [payments, total] = await Promise.all([
      this.paymentModel
        .find(filter, null, { bypassTenantGuard: true } as any)
        .sort({ createdAt: -1 })
        .skip((p - 1) * l)
        .limit(l),
      this.paymentModel.countDocuments(filter, { bypassTenantGuard: true } as any),
    ]);

    return {
      data: payments,
      meta: { total, page: p, limit: l, totalPages: Math.ceil(total / l) },
    };
  }

  @Get('payments/:id')
  @ApiOperation({ summary: 'Get payment details by ID (Admin only)' })
  async getPaymentDetail(@Param('id') id: string) {
    const payment = await this.paymentModel.findById(id, null, {
      bypassTenantGuard: true,
    } as any);
    if (!payment) {
      throw new NotFoundException('Payment not found');
    }
    return payment;
  }

  @Post('payments/:id/resync')
  @ApiOperation({ summary: 'Re-fetch payment from Razorpay and process capture (Admin only)' })
  async resyncPayment(@Param('id') id: string) {
    const payment = await this.paymentModel.findById(id, null, {
      bypassTenantGuard: true,
    } as any);
    if (!payment) {
      throw new NotFoundException('Payment not found');
    }

    const gatewayPayment = await this.paymentGateway.fetchPayment(
      payment.gatewayPaymentId || payment.gatewayOrderId,
    );

    return this.paymentCaptureService.processPaymentCaptured({
      paymentId: gatewayPayment.paymentId,
      orderId: payment.gatewayOrderId,
      amountPaise: gatewayPayment.amountPaise,
      currency: gatewayPayment.currency,
      feePaise: gatewayPayment.feePaise,
      taxPaise: gatewayPayment.taxPaise,
    });
  }

  @Get('transfers')
  @ApiOperation({ summary: 'List transfers across all tenants (Admin only)' })
  async listTransfers(
    @Query('status') status?: TransferStatus,
    @Query('tenantId') tenantId?: string,
  ) {
    const filter: Record<string, any> = {};
    if (status) filter.status = status;
    if (tenantId) filter.tenantId = new Types.ObjectId(tenantId);

    const transfers = await this.transferModel
      .find(filter, null, { bypassTenantGuard: true } as any)
      .sort({ createdAt: -1 })
      .limit(100);

    return { data: transfers };
  }

  @Post('transfers/:id/release')
  @ApiOperation({ summary: 'Manually release an ON_HOLD transfer to the owner (Admin only)' })
  async releaseTransfer(@Param('id') id: string, @Req() req: any) {
    const actor = req.user?.userId || 'ADMIN';
    return this.transferService.releaseTransferHold(id, actor);
  }

  @Post('transfers/:id/retry')
  @ApiOperation({ summary: 'Retry a failed transfer (Admin only)' })
  async retryTransfer(@Param('id') id: string) {
    const transfer = await this.transferModel.findById(id, null, {
      bypassTenantGuard: true,
    } as any);
    if (!transfer) {
      throw new NotFoundException('Transfer not found');
    }

    const booking = await this.bookingModel.findById(transfer.bookingId, null, {
      bypassTenantGuard: true,
    } as any);
    const payment = await this.paymentModel.findById(transfer.paymentId, null, {
      bypassTenantGuard: true,
    } as any);
    const tenant = await this.tenantModel.findById(transfer.tenantId);

    if (!booking || !payment || !tenant) {
      throw new BadRequestException('Associated booking, payment, or tenant missing');
    }

    return this.transferService.createTransferForBooking(booking, payment, tenant);
  }

  @Post('bookings/:id/refund')
  @ApiOperation({ summary: 'Admin force refund for blocked reversals or disputes' })
  async forceRefund(@Param('id') id: string, @Req() req: any) {
    const actor = req.user?.userId || 'ADMIN';
    return this.refundSagaService.forceAdminRefund(id, actor);
  }

  @Get('reconciliation/runs')
  @ApiOperation({ summary: 'List reconciliation audit runs' })
  async listReconciliationRuns() {
    const runs = await this.runModel.find().sort({ startedAt: -1 }).limit(30);
    return { data: runs };
  }

  @Post('reconciliation/run')
  @ApiOperation({ summary: 'Trigger nightly financial audit run on-demand' })
  async triggerAuditRun() {
    return this.reconciliationService.runNightlyAudit();
  }

  @Post('reconciliation/recover-webhooks')
  @ApiOperation({ summary: 'Trigger missed-webhook recovery run on-demand' })
  async triggerMissedWebhookRecovery() {
    return this.reconciliationService.runMissedWebhookRecovery();
  }

  @Get('finance/summary')
  @ApiOperation({ summary: 'Get platform-wide financial summary across all tenants' })
  async getFinanceSummary() {
    const [payments, transfers, refunds] = await Promise.all([
      this.paymentModel.find({ status: PaymentStatus.CAPTURED }, null, {
        bypassTenantGuard: true,
      } as any),
      this.transferModel.find({ status: TransferStatus.PROCESSED }, null, {
        bypassTenantGuard: true,
      } as any),
      this.refundModel.find({ status: 'PROCESSED' }, null, {
        bypassTenantGuard: true,
      } as any),
    ]);

    let totalGrossVolumePaise = 0;
    let totalPgFeesPaise = 0;
    for (const p of payments) {
      totalGrossVolumePaise += p.amountPaise;
      totalPgFeesPaise += (p.feePaise || 0) + (p.taxPaise || 0);
    }

    let totalTransfersSettledPaise = 0;
    let totalTransfersOnHoldPaise = 0;
    for (const t of transfers) {
      if (t.onHold) totalTransfersOnHoldPaise += t.amountPaise;
      else totalTransfersSettledPaise += t.amountPaise;
    }

    let totalRefundsPaise = 0;
    for (const r of refunds) {
      totalRefundsPaise += r.amountPaise;
    }

    const bookingIds = payments.map(p => p.bookingId).filter(Boolean);
    const bookings = bookingIds.length
      ? await this.bookingModel
          .find(
            { _id: { $in: bookingIds } },
            { 'pricing.platformFeePaise': 1 },
            { bypassTenantGuard: true } as any,
          )
          .lean()
      : [];

    let totalPlatformFeeGrossPaise = 0;
    for (const b of bookings as any[]) {
      totalPlatformFeeGrossPaise += b.pricing?.platformFeePaise || 0;
    }
    // Integer GST extraction (18% inclusive: fee * 1800 / 11800)
    const totalPlatformFeeGstPaise = Math.round((totalPlatformFeeGrossPaise * 1800) / 11800);
    const totalNetPlatformRevenuePaise = Math.max(0, totalPlatformFeeGrossPaise - totalPgFeesPaise);

    return {
      totalGrossVolumePaise,
      totalPlatformFeeGrossPaise,
      totalPlatformFeeGstPaise,
      totalNetPlatformRevenuePaise,
      totalPgFeesPaise,
      totalTransfersSettledPaise,
      totalTransfersOnHoldPaise,
      totalRefundsPaise,
      capturedPaymentsCount: payments.length,
      processedTransfersCount: transfers.length,
      processedRefundsCount: refunds.length,
    };
  }
}
