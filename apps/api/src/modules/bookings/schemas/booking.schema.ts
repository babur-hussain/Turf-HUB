import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';
import { BookingSource, BookingStatus } from '@turfhub/shared';
import { CancellationPolicy, CancellationPolicySchema } from '../../venues/schemas/venue.schema';
import { tenantGuardPlugin } from '../../../common/database/plugins/tenant-guard.plugin';

export type BookingDocument = Booking & Document;

@Schema({ _id: false })
export class BookingPricing {
  @Prop({ type: Number, required: true })
  subtotalPaise!: number;

  @Prop({ type: Number, default: 0 })
  discountPaise!: number;

  @Prop({ type: Number, required: true })
  totalPaise!: number;

  @Prop({ type: Number, required: true })
  platformFeePaise!: number;

  @Prop({ type: Number, default: 0 })
  gatewayFeePaise!: number;

  @Prop({ type: Number, required: true })
  ownerAmountPaise!: number;

  @Prop({ type: Number, required: true })
  commissionBpsApplied!: number;

  @Prop({ type: Types.ObjectId, ref: 'Coupon' })
  couponId?: Types.ObjectId;
}

export const BookingPricingSchema = SchemaFactory.createForClass(BookingPricing);

@Schema({ _id: false })
export class CustomerSnapshot {
  @Prop({ type: String, required: true })
  name!: string;

  @Prop({ type: String, required: true })
  phone!: string;
}

export const CustomerSnapshotSchema = SchemaFactory.createForClass(CustomerSnapshot);

@Schema({ _id: false })
export class BookingCancellation {
  @Prop({ type: String, required: true })
  by!: string; // 'CUSTOMER' | 'TURF_OWNER' | 'ADMIN' | 'SYSTEM'

  @Prop({ type: String })
  reason?: string;

  @Prop({ type: Number, default: 0 })
  refundPaise!: number;

  @Prop({ type: Date, required: true })
  at!: Date;
}

export const BookingCancellationSchema = SchemaFactory.createForClass(BookingCancellation);

@Schema({ timestamps: true, collection: 'bookings' })
export class Booking {
  @Prop({ type: Types.ObjectId, required: true, ref: 'Tenant', index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true, ref: 'Venue', index: true })
  venueId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true, ref: 'Ground', index: true })
  groundId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true, ref: 'User', index: true })
  userId!: Types.ObjectId;

  @Prop({ type: [{ type: Types.ObjectId, ref: 'Slot' }], required: true })
  slotIds!: Types.ObjectId[];

  @Prop({ type: Date, required: true, index: true })
  startTime!: Date;

  @Prop({ type: Date, required: true })
  endTime!: Date;

  @Prop({ type: String, enum: BookingSource, default: BookingSource.ONLINE })
  source!: BookingSource;

  @Prop({ type: String, enum: BookingStatus, default: BookingStatus.PENDING_PAYMENT, index: true })
  status!: BookingStatus;

  @Prop({ type: String, required: true, unique: true, uppercase: true, trim: true, index: true })
  bookingCode!: string;

  @Prop({ type: BookingPricingSchema, required: true })
  pricing!: BookingPricing;

  @Prop({ type: CustomerSnapshotSchema, required: true })
  customer!: CustomerSnapshot;

  @Prop({ type: String, required: true, index: true })
  idempotencyKey!: string;

  @Prop({ type: BookingCancellationSchema })
  cancellation?: BookingCancellation;

  @Prop({ type: CancellationPolicySchema })
  cancellationPolicySnapshot?: CancellationPolicy;

  @Prop({ type: Date })
  checkedInAt?: Date;

  @Prop({ type: String })
  notes?: string;

  createdAt!: Date;
  updatedAt!: Date;
}

export const BookingSchema = SchemaFactory.createForClass(Booking);

// Indexes
BookingSchema.index({ tenantId: 1, startTime: 1 });
BookingSchema.index({ userId: 1, createdAt: -1 });
BookingSchema.index({ groundId: 1, startTime: 1 });
BookingSchema.index({ userId: 1, idempotencyKey: 1 }, { unique: true });
BookingSchema.index({ tenantId: 1, status: 1 });

// Safety guard
BookingSchema.plugin(tenantGuardPlugin);
