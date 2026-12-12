import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';
import { SettlementMode, TransferStatus } from '@turfhub/shared';
import { tenantGuardPlugin } from '../../../common/database/plugins/tenant-guard.plugin';

export type TransferDocument = Transfer & Document;

@Schema({ timestamps: true, collection: 'transfers' })
export class Transfer {
  @Prop({ type: Types.ObjectId, required: true, ref: 'Tenant', index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true, ref: 'Booking', index: true })
  bookingId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true, ref: 'Payment', index: true })
  paymentId!: Types.ObjectId;

  @Prop({ type: String, unique: true, sparse: true, index: true })
  gatewayTransferId?: string;

  @Prop({ type: Number, required: true }) // Integer paise
  amountPaise!: number;

  @Prop({
    type: String,
    enum: TransferStatus,
    default: TransferStatus.PENDING,
    index: true,
  })
  status!: TransferStatus;

  @Prop({ type: Boolean, default: false })
  onHold!: boolean;

  @Prop({ type: Date, index: true })
  holdUntil?: Date;

  @Prop({ type: String, enum: SettlementMode, default: SettlementMode.AFTER_SLOT })
  settlementMode!: SettlementMode;

  @Prop({ type: Number, default: 0 })
  feesPaise!: number;

  @Prop({ type: Number, default: 0 })
  taxPaise!: number;

  @Prop({ type: Number, default: 0 })
  reversedAmountPaise!: number;

  @Prop({ type: Date })
  releasedAt?: Date;

  @Prop({ type: Date })
  processedAt?: Date;

  @Prop({ type: Object, default: {} })
  notes?: Record<string, string>;

  @Prop({ type: Object })
  error?: {
    code: string;
    message: string;
    at: Date;
  };

  createdAt!: Date;
  updatedAt!: Date;
}

export const TransferSchema = SchemaFactory.createForClass(Transfer);

// Indexes (allow replacement transfer after a full reversal of an on-hold transfer)
TransferSchema.index(
  { bookingId: 1, paymentId: 1 },
  {
    unique: true,
    partialFilterExpression: { status: { $ne: TransferStatus.REVERSED } },
  },
);
TransferSchema.index({ tenantId: 1, status: 1 });
TransferSchema.index({ onHold: 1, holdUntil: 1 });

// Plugin
TransferSchema.plugin(tenantGuardPlugin);
