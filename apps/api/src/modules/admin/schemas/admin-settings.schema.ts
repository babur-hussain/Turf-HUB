import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

export type AdminSettingDocument = AdminSetting & Document;

export const ADMIN_SETTINGS_GLOBAL_KEY = 'global';

@Schema({ _id: false })
export class GlobalNotificationPolicy {
  @Prop({ type: Boolean, default: true })
  pushEnabled!: boolean;

  @Prop({ type: Boolean, default: true })
  whatsappEnabled!: boolean;

  @Prop({ type: Boolean, default: true })
  emailEnabled!: boolean;

  @Prop({ type: Boolean, default: true })
  smsEnabled!: boolean;

  @Prop({ type: Boolean, default: true })
  inboxEnabled!: boolean;

  @Prop({ type: Boolean, default: true })
  respectUserPreferencesInBroadcasts!: boolean;

  @Prop({ type: Boolean, default: true })
  allowQuietHoursBypassForCritical!: boolean;

  @Prop({ type: Boolean, default: true })
  enforceOptInForPromotions!: boolean;

  @Prop({ type: Number, default: 120, min: 15, max: 360 })
  defaultReminderLeadMinutes!: number;

  @Prop({ type: Number, default: 10, min: 1, max: 100 })
  maxPushPerUserPerHour!: number;

  @Prop({ type: Boolean, default: true })
  defaultSoundEnabled!: boolean;

  @Prop({ type: Boolean, default: true })
  defaultBadgeEnabled!: boolean;

  @Prop({ type: Boolean, default: true })
  defaultRichMediaEnabled!: boolean;
}

export const GlobalNotificationPolicySchema =
  SchemaFactory.createForClass(GlobalNotificationPolicy);

export function createDefaultGlobalNotificationPolicy(): GlobalNotificationPolicy {
  return {
    pushEnabled: true,
    whatsappEnabled: true,
    emailEnabled: true,
    smsEnabled: true,
    inboxEnabled: true,
    respectUserPreferencesInBroadcasts: true,
    allowQuietHoursBypassForCritical: true,
    enforceOptInForPromotions: true,
    defaultReminderLeadMinutes: 120,
    maxPushPerUserPerHour: 10,
    defaultSoundEnabled: true,
    defaultBadgeEnabled: true,
    defaultRichMediaEnabled: true,
  };
}

@Schema({ _id: false })
export class GlobalPricingPolicy {
  @Prop({ type: Boolean, default: true })
  dynamicPricingEnabled!: boolean;

  @Prop({ type: Number, default: 10000, min: 100 }) // ₹100 min default
  minSlotPricePaise!: number;

  @Prop({ type: Number, default: 5000000, min: 1000 }) // ₹50,000 max default
  maxSlotPricePaise!: number;

  @Prop({ type: Number, default: 10000, min: 0, max: 30000 }) // max +100% surge cap
  maxSurgeBps!: number;

  @Prop({ type: Number, default: 7000, min: 0, max: 9000 }) // max 70% discount cap
  maxDiscountBps!: number;

  @Prop({ type: Boolean, default: true })
  allowOwnerDynamicRules!: boolean;

  @Prop({ type: Boolean, default: true })
  allowOwnerManualOverrides!: boolean;

  @Prop({ type: [Number], default: [60, 90, 120, 180] })
  defaultAllowedSessionDurations!: number[];
}

export const GlobalPricingPolicySchema = SchemaFactory.createForClass(GlobalPricingPolicy);

export function createDefaultGlobalPricingPolicy(): GlobalPricingPolicy {
  return {
    dynamicPricingEnabled: true,
    minSlotPricePaise: 10000,
    maxSlotPricePaise: 5000000,
    maxSurgeBps: 10000,
    maxDiscountBps: 7000,
    allowOwnerDynamicRules: true,
    allowOwnerManualOverrides: true,
    defaultAllowedSessionDurations: [60, 90, 120, 180],
  };
}

@Schema({ collection: 'admin_settings', timestamps: true })
export class AdminSetting {
  @Prop({ type: String, required: true, unique: true, default: ADMIN_SETTINGS_GLOBAL_KEY })
  key!: string;

  @Prop({ type: Number, required: true, default: 250, min: 0, max: 3000 })
  defaultCommissionBps!: number;

  @Prop({ type: Number, required: true, default: 100000, min: 0 })
  refundThresholdPaise!: number;

  @Prop({ type: Number, required: true, default: 24, min: 0, max: 720 })
  transferHoldHours!: number;

  @Prop({ type: Boolean, required: true, default: false })
  maintenanceMode!: boolean;

  /**
   * Typed storage for key `scoring.enabledPacks`.
   * Null/undefined means all registered scoring packs are enabled.
   */
  @Prop({ type: [String], default: undefined })
  scoringEnabledPacks?: string[];

  @Prop({
    type: GlobalNotificationPolicySchema,
    default: createDefaultGlobalNotificationPolicy,
  })
  notificationPolicy?: GlobalNotificationPolicy;

  @Prop({
    type: GlobalPricingPolicySchema,
    default: createDefaultGlobalPricingPolicy,
  })
  pricingPolicy?: GlobalPricingPolicy;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  updatedBy?: Types.ObjectId;

  updatedAt?: Date;
}

export const AdminSettingSchema = SchemaFactory.createForClass(AdminSetting);
