import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';
import { ALLOWED_GROUND_SLOT_DURATIONS, GroundStatus, SportType } from '@turfhub/shared';
import { tenantGuardPlugin } from '../../../common/database/plugins/tenant-guard.plugin';

export type GroundDocument = Ground & Document;

@Schema({ _id: false })
export class SessionPackageDiscount {
  @Prop({ type: Number, required: true, min: 30, max: 720 })
  durationMinutes!: number;

  @Prop({ type: String, trim: true })
  label?: string;

  /**
   * Percentage discount in integer basis points (e.g. 500 = 5% off, 1000 = 10% off).
   */
  @Prop({ type: Number, default: 0, min: 0, max: 7000 })
  discountBps?: number;

  /**
   * Optional explicit fixed total price in integer paise for this session duration.
   * When set (> 0), overrides per-slot sum minus discountBps.
   */
  @Prop({ type: Number, min: 0 })
  fixedTotalPaise?: number;

  @Prop({ type: Boolean, default: true })
  active!: boolean;
}

export const SessionPackageDiscountSchema = SchemaFactory.createForClass(SessionPackageDiscount);

@Schema({ _id: false })
export class OperatingHour {
  @Prop({ type: Number, required: true, min: 0, max: 6 }) // 0 = Sunday, 6 = Saturday
  dayOfWeek!: number;

  @Prop({ type: String, required: true, match: /^([01]\d|2[0-3]):([0-5]\d)$/ }) // "HH:mm"
  open!: string;

  @Prop({ type: String, required: true, match: /^([01]\d|2[0-3]):([0-5]\d)$/ }) // "HH:mm"
  close!: string;
}

export const OperatingHourSchema = SchemaFactory.createForClass(OperatingHour);

@Schema({ timestamps: true, collection: 'grounds' })
export class Ground {
  @Prop({ type: Types.ObjectId, required: true, ref: 'Tenant', index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true, ref: 'Venue', index: true })
  venueId!: Types.ObjectId;

  @Prop({ type: String, required: true, trim: true })
  name!: string;

  @Prop({ type: String, enum: SportType, required: true })
  sport!: SportType;

  @Prop({ type: String, required: true })
  sizeLabel!: string; // e.g. "5-a-side", "Pitch A"

  @Prop({ type: String, required: true })
  surface!: string; // e.g. "Synthetic Turf", "Clay"

  @Prop({ type: Number, default: 10 })
  capacity!: number;

  @Prop({ type: Number, enum: [...ALLOWED_GROUND_SLOT_DURATIONS], default: 60 })
  slotDurationMinutes!: number;

  /**
   * Custom bookable session durations in minutes (e.g. [60, 90, 120, 180]).
   * Each entry must be a multiple of slotDurationMinutes.
   */
  @Prop({ type: [Number], default: [] })
  allowedSessionDurations!: number[];

  /**
   * Optional multi-hour / package pricing incentives per session duration.
   */
  @Prop({ type: [SessionPackageDiscountSchema], default: [] })
  sessionPackageDiscounts!: SessionPackageDiscount[];

  @Prop({ type: [OperatingHourSchema], default: [] })
  operatingHours!: OperatingHour[];

  @Prop({ type: Number, default: 1 })
  minBookingSlots!: number;

  @Prop({ type: Number, default: 4 })
  maxBookingSlots!: number;

  @Prop({ type: Number, default: 14 })
  advanceBookingDays!: number;

  @Prop({ type: Number, default: 0 })
  bufferMinutes!: number;

  @Prop({ type: Number, default: 30 })
  bookingCutoffMinutes!: number;

  @Prop({ type: String, enum: GroundStatus, default: GroundStatus.ACTIVE, index: true })
  status!: GroundStatus;

  @Prop({ type: Date, default: null })
  deletedAt?: Date | null;

  createdAt!: Date;
  updatedAt!: Date;
}

export const GroundSchema = SchemaFactory.createForClass(Ground);

// Indexes
GroundSchema.index({ tenantId: 1, venueId: 1 });
GroundSchema.index({ venueId: 1, sport: 1, status: 1 });

// Safety guard
GroundSchema.plugin(tenantGuardPlugin);
