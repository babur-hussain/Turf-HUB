import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';
import {
  DayType,
  OverrideDurationMode,
  PricingAdjustmentMode,
  PricingRuleKind,
  PricingStackMode,
} from '@turfhub/shared';
import { tenantGuardPlugin } from '../../../common/database/plugins/tenant-guard.plugin';

export type PricingRuleDocument = PricingRule & Document;

@Schema({ timestamps: true, collection: 'pricing_rules' })
export class PricingRule {
  @Prop({ type: Types.ObjectId, required: true, ref: 'Tenant', index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true, ref: 'Ground', index: true })
  groundId!: Types.ObjectId;

  @Prop({ type: String, required: true, trim: true })
  name!: string;

  @Prop({
    type: String,
    enum: PricingRuleKind,
    default: PricingRuleKind.BASE,
    index: true,
  })
  ruleKind!: PricingRuleKind;

  @Prop({
    type: String,
    enum: PricingAdjustmentMode,
    default: PricingAdjustmentMode.FIXED_PAISE,
  })
  adjustmentMode!: PricingAdjustmentMode;

  @Prop({ type: Number, default: 0 })
  priority!: number;

  @Prop({
    type: String,
    enum: PricingStackMode,
    default: PricingStackMode.STACK,
  })
  stackMode!: PricingStackMode;

  @Prop({ type: String, enum: DayType, default: DayType.ALL })
  dayType!: DayType;

  /**
   * Optional explicit days of week (0=Sun..6=Sat). When non-empty, restricts rule to those days.
   */
  @Prop({ type: [Number], default: [] })
  daysOfWeek!: number[];

  @Prop({ type: [Date], default: [] })
  dates!: Date[];

  @Prop({ type: String, required: true, match: /^([01]\d|2[0-3]):([0-5]\d)$/ }) // "HH:mm"
  startTime!: string;

  @Prop({ type: String, required: true, match: /^([01]\d|2[0-3]):([0-5]\d)$/ }) // "HH:mm"
  endTime!: string;

  @Prop({ type: Number, default: 0 }) // Integer paise (used for FIXED_PAISE)
  pricePaise!: number;

  /**
   * Integer basis points delta (e.g. +1500 = +15%, -1000 = -10%) when adjustmentMode is PERCENT_DELTA.
   */
  @Prop({ type: Number })
  adjustmentBps?: number;

  /**
   * Integer paise delta (e.g. +20000 = +₹200, -10000 = -₹100) when adjustmentMode is FLAT_DELTA.
   */
  @Prop({ type: Number })
  adjustmentPaise?: number;

  /**
   * Optional demand / occupancy trigger percentage (0-100). Rule triggers when date occupancy >= threshold.
   */
  @Prop({ type: Number, min: 0, max: 100 })
  occupancyThresholdPct?: number;

  /**
   * Early-bird trigger: slot start must be at least minLeadMinutes from booking time.
   */
  @Prop({ type: Number, min: 0 })
  minLeadMinutes?: number;

  /**
   * Last-minute trigger: slot start must be at most maxLeadMinutes from booking time.
   */
  @Prop({ type: Number, min: 0 })
  maxLeadMinutes?: number;

  /**
   * Manual override metadata (PERMANENT or TEMPORARY for N days / date range).
   */
  @Prop({ type: String, enum: OverrideDurationMode })
  overrideMode?: OverrideDurationMode;

  @Prop({ type: Number, min: 1, max: 365 })
  overrideDays?: number;

  /**
   * When true on a MANUAL_OVERRIDE, locks final slot price so dynamic rules do not alter it.
   */
  @Prop({ type: Boolean, default: true })
  lockPrice?: boolean;

  /**
   * When true, merges all slots inside [startTime, endTime] into a single combined session block
   * whose total session price is defined by this rule (rather than per-slot).
   */
  @Prop({ type: Boolean, default: false })
  mergeSlots?: boolean;

  @Prop({ type: String, enum: ['ADMIN', 'OWNER'], default: 'OWNER' })
  managedByRole?: 'ADMIN' | 'OWNER';

  @Prop({ type: String, trim: true })
  reason?: string;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  createdBy?: Types.ObjectId;

  @Prop({ type: Date })
  validFrom?: Date;

  @Prop({ type: Date })
  validTo?: Date;

  @Prop({ type: Boolean, default: true, index: true })
  active!: boolean;

  createdAt!: Date;
  updatedAt!: Date;
}

export const PricingRuleSchema = SchemaFactory.createForClass(PricingRule);

// Indexes
PricingRuleSchema.index({ tenantId: 1, groundId: 1, active: 1 });
PricingRuleSchema.index({ groundId: 1, ruleKind: 1, dayType: 1, priority: -1 });
PricingRuleSchema.index({ validTo: 1, active: 1 });

// Safety guard
PricingRuleSchema.plugin(tenantGuardPlugin);
