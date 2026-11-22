import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';
import { PaymentGateway, PaymentStatus } from '@turfhub/shared';
import { tenantGuardPlugin } from '../../../common/database/plugins/tenant-guard.plugin';

export type PaymentDocument = Payment & Document;

@Schema({ _id: false })
export class RawWebhookEvent {
  @Prop({ type: String, required: true })
  event!: string;

  @Prop({ type: Object, required: true })
  payload!: Record<string, any>;

  @Prop({ type: Date, default: () => new Date() })
  receivedAt!: Date;
}

export const RawWebhookEventSchema = SchemaFactory.createForClass(RawWebhookEvent);

@Schema({ timestamps: true, collection: 'payments' })
export class Payment {
  @Prop({ type: Types.ObjectId, required: true, ref: 'Tenant', index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true, ref: 'Booking', index: true })
  bookingId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true, ref: 'User', index: true })
  userId!: Types.ObjectId;

  @Prop({ type: String, enum: PaymentGateway, default: PaymentGateway.RAZORPAY })
  gateway!: PaymentGateway;

  @Prop({ type: String, required: true, unique: true, index: true })
  gatewayOrderId!: string;

  @Prop({ type: String, unique: true, sparse: true, index: true })
  gatewayPaymentId?: string;

  @Prop({ type: Number, required: true }) // Integer paise
  amountPaise!: number;

  @Prop({ type: String, enum: PaymentStatus, default: PaymentStatus.CREATED, index: true })
  status!: PaymentStatus;

  @Prop({ type: String })
  method?: string;

  @Prop({ type: Number, default: 0 })
  feePaise!: number;

  @Prop({ type: Number, default: 0 })
  taxPaise!: number;

  @Prop({ type: Boolean, default: false })
  paymentMismatch!: boolean;

  @Prop({ type: String })
  mismatchDetails?: string;

  @Prop({ type: Boolean, default: false })
  duplicateRefunded!: boolean;

  @Prop({ type: [RawWebhookEventSchema], default: [] })
  rawEvents!: RawWebhookEvent[];

  @Prop({ type: Date })
  capturedAt?: Date;

  createdAt!: Date;
  updatedAt!: Date;
}

export const PaymentSchema = SchemaFactory.createForClass(Payment);

// Indexes
PaymentSchema.index({ tenantId: 1, bookingId: 1 });
PaymentSchema.index({ tenantId: 1, status: 1 });

// Safety guard
PaymentSchema.plugin(tenantGuardPlugin);
