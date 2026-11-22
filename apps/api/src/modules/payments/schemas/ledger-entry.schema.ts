import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';
import { LedgerAccount, LedgerEntryType } from '@turfhub/shared';
import { tenantGuardPlugin } from '../../../common/database/plugins/tenant-guard.plugin';
import { appendOnlyPlugin } from '../../../common/database/plugins/append-only.plugin';

export type LedgerEntryDocument = LedgerEntry & Document;

@Schema({ timestamps: { createdAt: true, updatedAt: false }, collection: 'ledger_entries' })
export class LedgerEntry {
  @Prop({ type: Types.ObjectId, required: true, ref: 'Tenant', index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true, ref: 'Booking', index: true })
  bookingId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Payment', index: true })
  paymentId?: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Transfer', index: true })
  transferId?: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Refund', index: true })
  refundId?: Types.ObjectId;

  @Prop({ type: String, enum: LedgerEntryType, required: true, index: true })
  type!: LedgerEntryType;

  @Prop({ type: String, enum: ['DEBIT', 'CREDIT'], required: true })
  direction!: 'DEBIT' | 'CREDIT';

  @Prop({ type: String, enum: LedgerAccount, required: true, index: true })
  account!: LedgerAccount;

  @Prop({ type: Number, required: true }) // Integer paise, always > 0
  amountPaise!: number;

  @Prop({ type: Date, required: true, default: () => new Date() })
  occurredAt!: Date;

  @Prop({ type: Object, default: {} })
  meta?: Record<string, any>;
}

export const LedgerEntrySchema = SchemaFactory.createForClass(LedgerEntry);

// Compound indexes
LedgerEntrySchema.index({ tenantId: 1, bookingId: 1 });
LedgerEntrySchema.index({ bookingId: 1, account: 1 });
LedgerEntrySchema.index({ occurredAt: 1 });

// Plugins: Strict tenant boundary + Strict append-only
LedgerEntrySchema.plugin(tenantGuardPlugin);
LedgerEntrySchema.plugin(appendOnlyPlugin);
