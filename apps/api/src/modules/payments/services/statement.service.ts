import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { LedgerAccount } from '@turfhub/shared';
import { MonthlyStatement, MonthlyStatementDocument } from '../schemas/monthly-statement.schema';
import { LedgerEntry, LedgerEntryDocument } from '../schemas/ledger-entry.schema';
import { InvoiceGeneratorService } from './invoice-generator.service';

@Injectable()
export class StatementService {
  private readonly logger = new Logger(StatementService.name);

  constructor(
    @InjectModel(MonthlyStatement.name)
    private readonly statementModel: Model<MonthlyStatementDocument>,
    @InjectModel(LedgerEntry.name)
    private readonly ledgerModel: Model<LedgerEntryDocument>,
    @InjectModel('Booking')
    private readonly bookingModel: Model<any>,
    private readonly invoiceGenerator: InvoiceGeneratorService,
  ) {}

  /**
   * Generates or fetches the monthly payout statement for a tenant.
   * If closed, the statement is strictly immutable.
   */
  async getOrCreateMonthlyStatement(
    tenantId: string,
    period: string, // "YYYY-MM"
  ): Promise<MonthlyStatementDocument> {
    const tenantOid = new Types.ObjectId(tenantId);

    // 1. Return immutable statement if already closed
    const existing: any = await this.statementModel.findOne(
      { tenantId: tenantOid, yearMonth: period },
      null,
      { bypassTenantGuard: true } as any,
    );
    if (existing && existing.isClosed) {
      return existing as unknown as MonthlyStatementDocument;
    }

    // 2. Parse period start and end (UTC)
    const parts = (period || '').split('-');
    const year = parseInt(parts[0] || '2026', 10);
    const month = parseInt(parts[1] || '1', 10); // 1-12

    const startDate = new Date(Date.UTC(year, month - 1, 1, 0, 0, 0, 0));
    const endDate = new Date(Date.UTC(year, month, 0, 23, 59, 59, 999));

    // 3. Aggregate double-entry ledger entries for the period
    const ledgerEntries = await this.ledgerModel.find(
      {
        tenantId: tenantOid,
        occurredAt: { $gte: startDate, $lte: endDate },
      },
      null,
      { bypassTenantGuard: true } as any,
    );

    let grossBookingPaise = 0;
    let platformFeePaise = 0;
    let platformFeeGstPaise = 0;
    let gatewayFeePaise = 0;
    let routeFeePaise = 0;
    let settledPaise = 0;
    let refundedPaise = 0;

    for (const entry of ledgerEntries) {
      if (entry.account === LedgerAccount.PLAYER_PAYMENT && entry.direction === 'DEBIT') {
        grossBookingPaise += entry.amountPaise;
      } else if (entry.account === LedgerAccount.PLATFORM_FEE && entry.direction === 'CREDIT') {
        platformFeePaise += entry.amountPaise;
      } else if (entry.account === LedgerAccount.PLATFORM_FEE_GST && entry.direction === 'CREDIT') {
        platformFeeGstPaise += entry.amountPaise;
      } else if (entry.account === LedgerAccount.GATEWAY_FEE && entry.direction === 'CREDIT') {
        gatewayFeePaise += entry.amountPaise;
      } else if (entry.account === LedgerAccount.ROUTE_FEE && entry.direction === 'CREDIT') {
        routeFeePaise += entry.amountPaise;
      } else if (entry.account === LedgerAccount.OWNER_SETTLED && entry.direction === 'CREDIT') {
        settledPaise += entry.amountPaise;
      } else if (entry.account === LedgerAccount.REFUND && entry.direction === 'DEBIT') {
        refundedPaise += entry.amountPaise;
      }
    }

    const netEarnedPaise =
      grossBookingPaise -
      platformFeePaise -
      platformFeeGstPaise -
      gatewayFeePaise -
      routeFeePaise -
      refundedPaise;

    // 4. Fetch bookings in month for line items
    const bookings = await this.bookingModel.find(
      {
        tenantId: tenantOid,
        createdAt: { $gte: startDate, $lte: endDate },
      },
      null,
      { bypassTenantGuard: true } as any,
    );

    const lineItems = bookings.map(b => ({
      bookingCode: b.bookingCode || 'UNKNOWN',
      date: b.createdAt,
      grossPaise: b.pricing?.totalPaise || 0,
      platformFeePaise: b.pricing?.platformFeePaise || 0,
      gatewayFeePaise: 0,
      netPaise: b.pricing?.ownerAmountPaise || 0,
      status: b.status,
    }));

    const summary = {
      grossBookingPaise,
      platformFeePaise,
      platformFeeGstPaise,
      gatewayFeePaise,
      routeFeePaise,
      netEarnedPaise: Math.max(0, netEarnedPaise),
      settledPaise,
      onHoldPaise: Math.max(0, netEarnedPaise - settledPaise),
      refundedPaise,
      offlineWalkInPaise: 0,
    };

    if (existing) {
      existing.summary = summary as any;
      existing.lineItems = lineItems as any;
      await existing.save();
      return existing as unknown as MonthlyStatementDocument;
    }

    const statement = new this.statementModel({
      tenantId: tenantOid,
      yearMonth: period,
      isClosed: false,
      summary,
      lineItems,
    });

    await statement.save();
    return statement as unknown as MonthlyStatementDocument;
  }

  /**
   * Closes a monthly statement (makes it immutable) and generates sequential GST tax invoice.
   */
  async closeMonthlyStatement(tenantId: string, period: string): Promise<MonthlyStatementDocument> {
    const statement: any = await this.getOrCreateMonthlyStatement(tenantId, period);
    if (statement.isClosed) {
      return statement;
    }

    statement.isClosed = true;
    statement.closedAt = new Date();

    // Generate GST invoice for platform fee revenue
    const invoice = await this.invoiceGenerator.generateMonthlyInvoice({
      tenantId,
      period,
      taxableValuePaise: statement.summary.platformFeePaise,
      gstPaise: statement.summary.platformFeeGstPaise,
    });

    statement.invoiceNumber = invoice.invoiceNumber;
    await statement.save();

    this.logger.log(
      `Closed statement for tenant ${tenantId} (${period}) with invoice ${invoice.invoiceNumber}`,
    );
    return statement as unknown as MonthlyStatementDocument;
  }

  /**
   * Generates formatted CSV string for monthly statement export.
   */
  generateStatementCsv(statement: MonthlyStatementDocument): string {
    const headers = [
      'Booking Code',
      'Date',
      'Gross Total (INR)',
      'Platform Fee (INR)',
      'Net Owner Payout (INR)',
      'Status',
    ];

    const rows = (statement.lineItems || []).map(item => {
      const grossInr = (item.grossPaise / 100).toFixed(2);
      const feeInr = (item.platformFeePaise / 100).toFixed(2);
      const payoutInr = (item.netPaise / 100).toFixed(2);
      const dateStr = item.date ? new Date(item.date).toISOString().split('T')[0] : '';
      return `"${item.bookingCode}","${dateStr}",${grossInr},${feeInr},${payoutInr},"${item.status}"`;
    });

    const summaryRows = [
      '',
      '--- SUMMARY ---',
      `Gross Bookings (INR),${(statement.summary.grossBookingPaise / 100).toFixed(2)}`,
      `Platform Fee (INR),${(statement.summary.platformFeePaise / 100).toFixed(2)}`,
      `Platform GST (INR),${(statement.summary.platformFeeGstPaise / 100).toFixed(2)}`,
      `PG & Route Fees (INR),${((statement.summary.gatewayFeePaise + statement.summary.routeFeePaise) / 100).toFixed(2)}`,
      `Settled to Bank (INR),${(statement.summary.settledPaise / 100).toFixed(2)}`,
      `Refunds (INR),${(statement.summary.refundedPaise / 100).toFixed(2)}`,
      `Net Earned (INR),${(statement.summary.netEarnedPaise / 100).toFixed(2)}`,
    ];

    return [headers.join(','), ...rows, ...summaryRows].join('\n');
  }
}
