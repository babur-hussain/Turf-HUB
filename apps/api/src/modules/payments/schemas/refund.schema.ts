import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';
import { RefundStatus } from '@turfhub/shared';
import { tenantGuardPlugin } from '../../../common/database/plugins/tenant-guard.plugin';

export type RefundDocument = Refund & Document;

@Schema({ timestamps: true, collection: 'refunds' })
export class Refund {
  @Prop({ type: Types.ObjectId, required: true, ref: 'Tenant', index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true, ref: 'Booking', index: true })
  bookingId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true, ref: 'Payment', index: true })
  paymentId!: Types.ObjectId;

  @Prop({ type: String, unique: true, sparse: true, index: true })
  gatewayRefundId?: string;

  @Prop({ type: Number, required: true }) // Integer paise
  amountPaise!: number;

  @Prop({ type: String, default: RefundStatus.PENDING, index: true })
  status!: string;

  @Prop({ type: String })
  sagaStep?: string;

  @Prop({ type: String })
  reversalId?: string;

  @Prop({ type: String })
  arn?: string;

  @Prop({ type: String })
  reason?: string;

  @Prop({ type: Object })
  error?: {
    code: string;
    message: string;
    at: Date;
  };

  createdAt!: Date;
  updatedAt!: Date;
}

export const RefundSchema = SchemaFactory.createForClass(Refund);

// Indexes
RefundSchema.index({ tenantId: 1, bookingId: 1 });
RefundSchema.index({ tenantId: 1, status: 1 });

// Safety guard
RefundSchema.plugin(tenantGuardPlugin);
