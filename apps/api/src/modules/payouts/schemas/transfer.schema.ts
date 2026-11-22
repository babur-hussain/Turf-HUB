import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';
import { TransferStatus } from '@turfhub/shared';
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

  @Prop({ type: String, enum: TransferStatus, default: TransferStatus.PENDING, index: true })
  status!: TransferStatus;

  @Prop({ type: Date })
  holdUntil?: Date;

  @Prop({ type: Date })
  settledAt?: Date;

  createdAt!: Date;
  updatedAt!: Date;
}

export const TransferSchema = SchemaFactory.createForClass(Transfer);

// Indexes
TransferSchema.index({ tenantId: 1, status: 1 });

// Safety guard
TransferSchema.plugin(tenantGuardPlugin);
