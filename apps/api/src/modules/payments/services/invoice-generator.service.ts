import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { ConfigService } from '@nestjs/config';
import { InvoiceStatus } from '@turfhub/shared';
import { Invoice, InvoiceDocument } from '../schemas/invoice.schema';
import { Counter, CounterDocument } from '../schemas/counter.schema';

@Injectable()
export class InvoiceGeneratorService {
  private readonly logger = new Logger(InvoiceGeneratorService.name);

  constructor(
    @InjectModel(Invoice.name)
    private readonly invoiceModel: Model<InvoiceDocument>,
    @InjectModel(Counter.name)
    private readonly counterModel: Model<CounterDocument>,
    @InjectModel('Tenant')
    private readonly tenantModel: Model<any>,
    private readonly configService: ConfigService,
  ) {}

  /**
   * Computes the Indian Financial Year (April 1 to March 31).
   * E.g. November 2026 -> FY26-27, January 2027 -> FY26-27.
   */
  getFinancialYear(date: Date = new Date()): string {
    const year = date.getFullYear();
    const month = date.getMonth(); // 0-indexed: 0 = Jan, 3 = Apr
    if (month >= 3) {
      const currentYY = String(year).slice(-2);
      const nextYY = String(year + 1).slice(-2);
      return `FY${currentYY}-${nextYY}`;
    } else {
      const prevYY = String(year - 1).slice(-2);
      const currentYY = String(year).slice(-2);
      return `FY${prevYY}-${currentYY}`;
    }
  }

  /**
   * Generates atomic, gap-free sequential invoice number.
   * Format: TH/FY26-27/00001
   */
  async generateNextInvoiceNumber(date: Date = new Date()): Promise<string> {
    const fy = this.getFinancialYear(date);
    const counterId = `invoice_${fy}`;

    const counter = await this.counterModel.findOneAndUpdate(
      { _id: counterId },
      { $inc: { seq: 1 } },
      { upsert: true, new: true },
    );

    const seqPadded = String(counter.seq).padStart(5, '0');
    return `TH/${fy}/${seqPadded}`;
  }

  /**
   * Generates or retrieves the GST tax invoice for a tenant's monthly platform commission.
   */
  async generateMonthlyInvoice(params: {
    tenantId: string;
    period: string; // "YYYY-MM"
    taxableValuePaise: number;
    gstPaise: number;
  }): Promise<InvoiceDocument> {
    const tenantOid = new Types.ObjectId(params.tenantId);

    // 1. Idempotency check: only one invoice per tenant per period
    const existing = await this.invoiceModel.findOne(
      { tenantId: tenantOid, period: params.period },
      null,
      { bypassTenantGuard: true } as any,
    );
    if (existing) {
      return existing as unknown as InvoiceDocument;
    }

    const tenant = await this.tenantModel.findById(tenantOid);
    if (!tenant) {
      throw new Error(`Tenant ${params.tenantId} not found for invoice generation`);
    }

    const invoiceNumber = await this.generateNextInvoiceNumber();
    const sacCode = this.configService.get<string>('PLATFORM_FEE_SAC_CODE') || '998599';
    const gstRateBps = this.configService.get<number>('GST_RATE_BPS') || 1800;

    const invoiceDoc = new this.invoiceModel({
      invoiceNumber,
      tenantId: tenantOid,
      period: params.period,
      sacCode,
      taxableValuePaise: params.taxableValuePaise,
      gstRateBps,
      gstPaise: params.gstPaise,
      totalPaise: params.taxableValuePaise + params.gstPaise,
      tenantDetails: {
        businessName: tenant.businessName || tenant.name || 'Turf Owner',
        gstin: tenant.kyc?.gstin,
        address: tenant.address || {},
      },
      status: InvoiceStatus.GENERATED,
      issuedAt: new Date(),
    });

    try {
      await invoiceDoc.save();
      this.logger.log(
        `Generated invoice ${invoiceNumber} for tenant ${params.tenantId} (${params.period})`,
      );
      return invoiceDoc;
    } catch (err: any) {
      if (err.code === 11000) {
        return (await this.invoiceModel.findOne(
          { tenantId: tenantOid, period: params.period },
          null,
          { bypassTenantGuard: true } as any,
        )) as unknown as InvoiceDocument;
      }
      throw err;
    }
  }
}
