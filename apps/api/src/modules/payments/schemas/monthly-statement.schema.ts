import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';
import { tenantGuardPlugin } from '../../../common/database/plugins/tenant-guard.plugin';

export type MonthlyStatementDocument = MonthlyStatement & Document;

@Schema({ _id: false })
export class StatementSummary {
  @Prop({ type: Number, default: 0 })
  grossBookingPaise!: number;

  @Prop({ type: Number, default: 0 })
  platformFeePaise!: number;

  @Prop({ type: Number, default: 0 })
  platformFeeGstPaise!: number;

  @Prop({ type: Number, default: 0 })
  gatewayFeePaise!: number;

  @Prop({ type: Number, default: 0 })
  routeFeePaise!: number;

  @Prop({ type: Number, default: 0 })
  netEarnedPaise!: number;

  @Prop({ type: Number, default: 0 })
  settledPaise!: number;

  @Prop({ type: Number, default: 0 })
  onHoldPaise!: number;

  @Prop({ type: Number, default: 0 })
  refundedPaise!: number;

  @Prop({ type: Number, default: 0 })
  offlineWalkInPaise!: number;
}

export const StatementSummarySchema = SchemaFactory.createForClass(StatementSummary);

@Schema({ _id: false })
export class StatementLineItem {
  @Prop({ type: String, required: true })
  bookingCode!: string;

  @Prop({ type: Date, required: true })
  date!: Date;

  @Prop({ type: Number, required: true })
  grossPaise!: number;

  @Prop({ type: Number, required: true })
  platformFeePaise!: number;

  @Prop({ type: Number, required: true })
  gatewayFeePaise!: number;

  @Prop({ type: Number, required: true })
  netPaise!: number;

  @Prop({ type: String, required: true })
  status!: string;
}

export const StatementLineItemSchema = SchemaFactory.createForClass(StatementLineItem);

@Schema({ timestamps: true, collection: 'monthly_statements' })
export class MonthlyStatement {
  @Prop({ type: Types.ObjectId, required: true, ref: 'Tenant', index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: String, required: true, index: true }) // e.g. "2026-11"
  yearMonth!: string;

  @Prop({ type: Boolean, default: false })
  isClosed!: boolean;

  @Prop({ type: String })
  invoiceNumber?: string;

  @Prop({ type: Date })
  closedAt?: Date;

  @Prop({ type: StatementSummarySchema, required: true })
  summary!: StatementSummary;

  @Prop({ type: [StatementLineItemSchema], default: [] })
  lineItems!: StatementLineItem[];
}

export const MonthlyStatementSchema = SchemaFactory.createForClass(MonthlyStatement);

MonthlyStatementSchema.index({ tenantId: 1, yearMonth: 1 }, { unique: true });
MonthlyStatementSchema.plugin(tenantGuardPlugin);
