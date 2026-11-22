import { Controller, Get, Post, Param, Query, Res, NotFoundException } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { Response } from 'express';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Roles } from '../../../common/decorators/roles.decorator';
import { RequireTenant } from '../../../common/decorators/tenant.decorator';
import { UserRole, TransferStatus } from '@turfhub/shared';
import { getRequiredTenantId } from '../../../common/tenant/tenant-context';
import { Transfer, TransferDocument } from '../schemas/transfer.schema';
import { Invoice, InvoiceDocument } from '../schemas/invoice.schema';
import { StatementService } from '../services/statement.service';

@ApiTags('Owner Payouts & Finance')
@ApiBearerAuth()
@RequireTenant()
@Roles(UserRole.OWNER, UserRole.STAFF)
@Controller('v1/owner')
export class OwnerPayoutsController {
  constructor(
    @InjectModel(Transfer.name)
    private readonly transferModel: Model<TransferDocument>,
    @InjectModel(Invoice.name)
    private readonly invoiceModel: Model<InvoiceDocument>,
    @InjectModel('Booking')
    private readonly bookingModel: Model<any>,
    private readonly statementService: StatementService,
  ) {}

  @Get('payouts')
  @ApiOperation({ summary: 'List all Route transfers/payouts for the active tenant' })
  async listPayouts(@Query('status') status?: TransferStatus) {
    const tenantId = new Types.ObjectId(getRequiredTenantId());
    const filter: Record<string, any> = { tenantId };
    if (status) filter.status = status;

    const transfers = await this.transferModel.find(filter).sort({ createdAt: -1 }).limit(50);

    return {
      data: transfers.map(t => ({
        id: t._id.toString(),
        bookingId: t.bookingId.toString(),
        amountPaise: t.amountPaise,
        status: t.status,
        onHold: t.onHold,
        holdUntil: t.holdUntil,
        settlementMode: t.settlementMode,
        feesPaise: t.feesPaise,
        taxPaise: t.taxPaise,
        releasedAt: t.releasedAt,
        processedAt: t.processedAt,
        createdAt: t.createdAt,
      })),
    };
  }

  @Get('payouts/summary')
  @ApiOperation({ summary: 'Get lifetime payout earnings, settled amounts, and on-hold amounts' })
  async getPayoutsSummary() {
    const tenantId = new Types.ObjectId(getRequiredTenantId());

    const transfers = await this.transferModel.find({ tenantId });

    let totalTransferredPaise = 0;
    let settledPaise = 0;
    let onHoldPaise = 0;
    let feesPaise = 0;

    for (const t of transfers) {
      if (t.status === TransferStatus.PROCESSED) {
        totalTransferredPaise += t.amountPaise;
        feesPaise += (t.feesPaise || 0) + (t.taxPaise || 0);
        if (t.onHold) {
          onHoldPaise += t.amountPaise;
        } else {
          settledPaise += t.amountPaise;
        }
      }
    }

    return {
      totalTransferredPaise,
      settledPaise,
      onHoldPaise,
      feesPaise,
      transferCount: transfers.length,
    };
  }

  @Get('payouts/bookings/:bookingId')
  @ApiOperation({ summary: 'Get detailed owner financial breakdown for a specific booking' })
  async getBookingPayoutBreakdown(@Param('bookingId') bookingId: string) {
    const tenantId = new Types.ObjectId(getRequiredTenantId());
    const bOid = new Types.ObjectId(bookingId);

    const booking = await this.bookingModel.findOne({ _id: bOid, tenantId });
    if (!booking) {
      throw new NotFoundException({
        code: 'BOOKING_NOT_FOUND',
        message: 'Booking not found for active tenant',
      });
    }

    const transfer = await this.transferModel.findOne({ bookingId: bOid, tenantId });

    return {
      bookingId: booking._id.toString(),
      bookingCode: booking.bookingCode,
      totalPaise: booking.pricing?.totalPaise || 0,
      platformFeePaise: booking.pricing?.platformFeePaise || 0,
      ownerAmountPaise: booking.pricing?.ownerAmountPaise || 0,
      transfer: transfer
        ? {
            id: transfer._id.toString(),
            amountPaise: transfer.amountPaise,
            status: transfer.status,
            onHold: transfer.onHold,
            holdUntil: transfer.holdUntil,
            feesPaise: transfer.feesPaise,
            taxPaise: transfer.taxPaise,
            releasedAt: transfer.releasedAt,
          }
        : null,
      transferReview: booking.transferReview || false,
      disputed: booking.disputed || false,
    };
  }

  @Get('statements/:month')
  @ApiOperation({ summary: 'Get monthly statement JSON for a given period (YYYY-MM)' })
  async getMonthlyStatement(@Param('month') month: string) {
    const tenantId = getRequiredTenantId();
    return this.statementService.getOrCreateMonthlyStatement(tenantId, month);
  }

  @Get('statements/:month/export')
  @ApiOperation({ summary: 'Download monthly statement as RFC-4180 CSV' })
  async exportStatementCsv(@Param('month') month: string, @Res() res: Response) {
    const tenantId = getRequiredTenantId();
    const statement = await this.statementService.getOrCreateMonthlyStatement(tenantId, month);
    const csvData = this.statementService.generateStatementCsv(statement);

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="statement-${month}.csv"`);
    res.send(csvData);
  }

  @Post('statements/:month/close')
  @ApiOperation({
    summary: 'Close a monthly statement, lock it immutable, and issue GST tax invoice',
  })
  async closeMonthlyStatement(@Param('month') month: string) {
    const tenantId = getRequiredTenantId();
    return this.statementService.closeMonthlyStatement(tenantId, month);
  }

  @Get('invoices')
  @ApiOperation({ summary: 'List platform commission GST tax invoices for active tenant' })
  async listInvoices() {
    const tenantId = new Types.ObjectId(getRequiredTenantId());
    const invoices = await this.invoiceModel.find({ tenantId }).sort({ createdAt: -1 });

    return {
      data: invoices.map(inv => ({
        id: inv._id.toString(),
        invoiceNumber: inv.invoiceNumber,
        period: inv.period,
        sacCode: inv.sacCode,
        taxableValuePaise: inv.taxableValuePaise,
        gstRateBps: inv.gstRateBps,
        gstPaise: inv.gstPaise,
        totalPaise: inv.totalPaise,
        status: inv.status,
        issuedAt: inv.createdAt,
      })),
    };
  }

  @Get('invoices/:id')
  @ApiOperation({ summary: 'Get details of a specific tax invoice' })
  async getInvoiceDetail(@Param('id') id: string) {
    const tenantId = new Types.ObjectId(getRequiredTenantId());
    const invoice = await this.invoiceModel.findOne({
      _id: new Types.ObjectId(id),
      tenantId,
    });
    if (!invoice) {
      throw new NotFoundException({
        code: 'INVOICE_NOT_FOUND',
        message: 'Tax invoice not found',
      });
    }
    return invoice;
  }
}
