import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';
import { InvoiceStatus } from '@turfhub/shared';
import { tenantGuardPlugin } from '../../../common/database/plugins/tenant-guard.plugin';

export type InvoiceDocument = Invoice & Document;

@Schema({ _id: false })
export class InvoiceTenantDetails {
  @Prop({ type: String, required: true })
  businessName!: string;

  @Prop({ type: String })
  gstin?: string;

  @Prop({ type: Object, required: true })
  address!: Record<string, any>;
}

export const InvoiceTenantDetailsSchema = SchemaFactory.createForClass(InvoiceTenantDetails);

@Schema({ timestamps: true, collection: 'invoices' })
export class Invoice {
  @Prop({ type: String, required: true, unique: true, index: true })
  invoiceNumber!: string; // e.g. "TH/26-27/00001"

  @Prop({ type: Types.ObjectId, required: true, ref: 'Tenant', index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: String, required: true, index: true }) // e.g. "2026-11"
  period!: string;

  @Prop({ type: String, required: true, default: '998319' })
  sacCode!: string;

  @Prop({ type: Number, required: true }) // Integer paise
  taxableValuePaise!: number;

  @Prop({ type: Number, required: true, default: 1800 }) // 1800 = 18%
  gstRateBps!: number;

  @Prop({ type: Number, required: true }) // Integer paise
  gstPaise!: number;

  @Prop({ type: Number, required: true }) // Integer paise
  totalPaise!: number;

  @Prop({ type: InvoiceTenantDetailsSchema, required: true })
  tenantDetails!: InvoiceTenantDetails;

  @Prop({ type: String, enum: InvoiceStatus, default: InvoiceStatus.GENERATED, index: true })
  status!: InvoiceStatus;

  createdAt!: Date;
  updatedAt!: Date;
}

export const InvoiceSchema = SchemaFactory.createForClass(Invoice);

InvoiceSchema.index({ tenantId: 1, period: 1 });
InvoiceSchema.plugin(tenantGuardPlugin);
