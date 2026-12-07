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

  @Prop({ type: Number, default: 0 })
  packageDiscountPaise?: number;

  @Prop({ type: Object })
  pricingBreakdownSnapshot?: {
    baseSubtotalPaise: number;
    dynamicDeltaPaise: number;
    manualOverrideCount: number;
    packageDiscountPaise: number;
    appliedRules: Array<{
      ruleId?: string;
      name: string;
      ruleKind: string;
      adjustmentMode: string;
      deltaPaise: number;
    }>;
  };
}

export const BookingPricingSchema = SchemaFactory.createForClass(BookingPricing);

@Schema({ _id: false })
export class CustomerSnapshot {
  @Prop({ type: String, required: true })
  name!: string;

  @Prop({ type: String, required: true })
  phone!: string;

  @Prop({ type: String })
  email?: string;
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

@Schema({ _id: false })
export class StatusHistoryItem {
  @Prop({ type: String, enum: BookingStatus, required: true })
  from!: BookingStatus;

  @Prop({ type: String, enum: BookingStatus, required: true })
  to!: BookingStatus;

  @Prop({ type: Date, default: () => new Date() })
  at!: Date;

  @Prop({ type: Object, required: true })
  actor!: {
    userId?: Types.ObjectId | string;
    role: string;
  };

  @Prop({ type: String })
  reason?: string;
}

export const StatusHistoryItemSchema = SchemaFactory.createForClass(StatusHistoryItem);

@Schema({ _id: false })
export class CheckedInBy {
  @Prop({ type: Types.ObjectId, required: true })
  userId!: Types.ObjectId;

  @Prop({ type: String, required: true })
  name!: string;
}

export const CheckedInBySchema = SchemaFactory.createForClass(CheckedInBy);

@Schema({ _id: false })
export class OfflinePayment {
  @Prop({ type: String, enum: ['CASH', 'UPI', 'CARD', 'OTHER'], required: true })
  mode!: 'CASH' | 'UPI' | 'CARD' | 'OTHER';

  @Prop({ type: Date, default: () => new Date() })
  collectedAt!: Date;

  @Prop({ type: Types.ObjectId, required: true })
  collectedByUserId!: Types.ObjectId;
}

export const OfflinePaymentSchema = SchemaFactory.createForClass(OfflinePayment);

@Schema({ _id: false })
export class BookingReminders {
  @Prop({ type: Boolean, default: false })
  sent120m!: boolean;

  @Prop({ type: Boolean, default: false })
  sent30m!: boolean;
}

export const BookingRemindersSchema = SchemaFactory.createForClass(BookingReminders);

@Schema({ _id: false })
export class BookingAddOn {
  @Prop({ type: String, required: true })
  id!: string;

  @Prop({ type: String, required: true })
  name!: string;

  @Prop({ type: Number, required: true })
  pricePaise!: number;

  @Prop({ type: Number, default: 1 })
  quantity!: number;
}
export const BookingAddOnSchema = SchemaFactory.createForClass(BookingAddOn);

@Schema({ _id: false })
export class BookingPlayer {
  @Prop({ type: String, required: true })
  name!: string;

  @Prop({ type: String })
  phone?: string;

  @Prop({ type: String })
  role?: string;
}
export const BookingPlayerSchema = SchemaFactory.createForClass(BookingPlayer);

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

  @Prop({ type: [StatusHistoryItemSchema], default: [] })
  statusHistory!: StatusHistoryItem[];

  @Prop({ type: String, required: true, unique: true, uppercase: true, trim: true, index: true })
  bookingCode!: string;

  @Prop({ type: BookingPricingSchema, required: true })
  pricing!: BookingPricing;

  @Prop({ type: CustomerSnapshotSchema, required: true })
  customer!: CustomerSnapshot;

  @Prop({ type: String, required: true, index: true })
  idempotencyKey!: string;

  @Prop({ type: Date, index: true })
  holdExpiresAt?: Date;

  @Prop({ type: BookingCancellationSchema })
  cancellation?: BookingCancellation;

  @Prop({ type: CancellationPolicySchema })
  cancellationPolicySnapshot?: CancellationPolicy;

  @Prop({ type: Date })
  checkedInAt?: Date;

  @Prop({ type: CheckedInBySchema })
  checkedInBy?: CheckedInBy;

  @Prop({ type: OfflinePaymentSchema })
  offlinePayment?: OfflinePayment;

  @Prop({ type: BookingRemindersSchema, default: () => ({ sent120m: false, sent30m: false }) })
  reminders!: BookingReminders;

  @Prop({ type: Types.ObjectId, ref: 'Payment' })
  paymentId?: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Transfer' })
  transferId?: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Refund' })
  refundId?: Types.ObjectId;

  @Prop({ type: Boolean, default: false })
  paymentMismatch?: boolean;

  @Prop({ type: Boolean, default: false })
  disputed?: boolean;

  @Prop({ type: Boolean, default: false })
  transferReview?: boolean;

  @Prop({ type: String })
  notes?: string;

  @Prop({ type: String, uppercase: true, trim: true, index: true })
  couponCode?: string;

  @Prop({ type: [BookingAddOnSchema], default: [] })
  addOns!: BookingAddOn[];

  @Prop({ type: [BookingPlayerSchema], default: [] })
  players!: BookingPlayer[];

  @Prop({ type: String })
  teamName?: string;

  @Prop({ type: Boolean, default: false })
  splitBill?: boolean;

  createdAt!: Date;
  updatedAt!: Date;
}

export const BookingSchema = SchemaFactory.createForClass(Booking);

// Indexes
BookingSchema.index({ tenantId: 1, startTime: 1 });
BookingSchema.index({ userId: 1, createdAt: -1 });
BookingSchema.index({ groundId: 1, startTime: 1 });
BookingSchema.index({ userId: 1, idempotencyKey: 1 }, { unique: true });
BookingSchema.index({ tenantId: 1, status: 1, startTime: 1 });
BookingSchema.index({ status: 1, holdExpiresAt: 1 });
BookingSchema.index({ status: 1, endTime: 1 });
BookingSchema.index({ status: 1, startTime: 1 });

// Safety guard
BookingSchema.plugin(tenantGuardPlugin);
