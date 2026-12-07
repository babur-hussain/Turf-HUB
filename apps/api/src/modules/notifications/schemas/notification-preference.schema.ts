import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';
import { NotificationCategory } from '@turfhub/shared';

export type NotificationPreferenceDocument = NotificationPreference & Document;

@Schema({ _id: false })
export class ChannelPreferenceMap {
  @Prop({ type: Boolean, default: true })
  PUSH!: boolean;

  @Prop({ type: Boolean, default: true })
  WHATSAPP!: boolean;

  @Prop({ type: Boolean, default: true })
  SMS!: boolean;

  @Prop({ type: Boolean, default: true })
  EMAIL!: boolean;

  @Prop({ type: Boolean, default: true })
  INBOX!: boolean;
}

export const ChannelPreferenceMapSchema = SchemaFactory.createForClass(ChannelPreferenceMap);

@Schema({ _id: false })
export class QuietHours {
  @Prop({ type: Boolean, default: false })
  enabled!: boolean;

  @Prop({ type: String, default: '22:00' })
  start!: string; // 'HH:mm'

  @Prop({ type: String, default: '07:00' })
  end!: string; // 'HH:mm'

  @Prop({ type: String, default: 'Asia/Kolkata' })
  timezone!: string;
}

export const QuietHoursSchema = SchemaFactory.createForClass(QuietHours);

@Schema({ _id: false })
export class PushCapabilities {
  @Prop({ type: Boolean, default: true })
  soundEnabled!: boolean;

  @Prop({ type: Boolean, default: true })
  vibrationEnabled!: boolean;

  @Prop({ type: Boolean, default: true })
  badgeEnabled!: boolean;

  @Prop({ type: Boolean, default: true })
  richMediaEnabled!: boolean;

  @Prop({ type: Boolean, default: true })
  bookingAlerts!: boolean;

  @Prop({ type: Boolean, default: true })
  liveMatchAlerts!: boolean;

  @Prop({ type: Boolean, default: true })
  waitlistAlerts!: boolean;

  @Prop({ type: Number, enum: [30, 60, 120], default: 120 })
  reminderLeadMinutes!: number;

  @Prop({ type: String, enum: ['ALL_EVENTS', 'MILESTONES', 'FINAL_ONLY'], default: 'MILESTONES' })
  matchFollowGranularity!: 'ALL_EVENTS' | 'MILESTONES' | 'FINAL_ONLY';
}

export const PushCapabilitiesSchema = SchemaFactory.createForClass(PushCapabilities);

export function createDefaultCategoryPreferences(): Record<
  NotificationCategory,
  {
    PUSH: boolean;
    WHATSAPP: boolean;
    SMS: boolean;
    EMAIL: boolean;
    INBOX: boolean;
  }
> {
  return {
    [NotificationCategory.BOOKINGS]: {
      PUSH: true,
      WHATSAPP: true,
      SMS: true,
      EMAIL: true,
      INBOX: true,
    },
    [NotificationCategory.REMINDERS]: {
      PUSH: true,
      WHATSAPP: false,
      SMS: false,
      EMAIL: false,
      INBOX: true,
    },
    [NotificationCategory.REFUNDS]: {
      PUSH: true,
      WHATSAPP: true,
      SMS: true,
      EMAIL: true,
      INBOX: true,
    },
    [NotificationCategory.PAYOUTS]: {
      PUSH: true,
      WHATSAPP: true,
      SMS: true,
      EMAIL: true,
      INBOX: true,
    },
    [NotificationCategory.DIGESTS]: {
      PUSH: true,
      WHATSAPP: false,
      SMS: false,
      EMAIL: true,
      INBOX: true,
    },
    [NotificationCategory.PROMOTIONS]: {
      PUSH: false,
      WHATSAPP: false,
      SMS: false,
      EMAIL: false,
      INBOX: false,
    },
  };
}

export function createDefaultPushCapabilities(): PushCapabilities {
  return {
    soundEnabled: true,
    vibrationEnabled: true,
    badgeEnabled: true,
    richMediaEnabled: true,
    bookingAlerts: true,
    liveMatchAlerts: true,
    waitlistAlerts: true,
    reminderLeadMinutes: 120,
    matchFollowGranularity: 'MILESTONES',
  };
}

@Schema({ timestamps: true, collection: 'notification_preferences' })
export class NotificationPreference {
  @Prop({ type: Types.ObjectId, required: true, unique: true, ref: 'User', index: true })
  userId!: Types.ObjectId;

  @Prop({ type: Boolean, default: true })
  pushEnabled!: boolean;

  @Prop({
    type: Map,
    of: ChannelPreferenceMapSchema,
    default: createDefaultCategoryPreferences,
  })
  categories!: Map<string, ChannelPreferenceMap>;

  @Prop({
    type: QuietHoursSchema,
    default: () => ({ enabled: false, start: '22:00', end: '07:00', timezone: 'Asia/Kolkata' }),
  })
  quietHours!: QuietHours;

  @Prop({
    type: PushCapabilitiesSchema,
    default: createDefaultPushCapabilities,
  })
  capabilities!: PushCapabilities;

  @Prop({ type: String, default: 'en' })
  language!: string;

  @Prop({ type: Boolean, default: false })
  whatsappConsent!: boolean;

  createdAt!: Date;
  updatedAt!: Date;
}

export const NotificationPreferenceSchema = SchemaFactory.createForClass(NotificationPreference);
