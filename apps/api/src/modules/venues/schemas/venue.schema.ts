import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';
import { SportType, VenueStatus, DEFAULT_TIMEZONE } from '@turfhub/shared';
import { tenantGuardPlugin } from '../../../common/database/plugins/tenant-guard.plugin';

export type VenueDocument = Venue & Document;

@Schema({ _id: false })
export class Address {
  @Prop({ type: String, required: true })
  line1!: string;

  @Prop({ type: String })
  line2?: string;

  @Prop({ type: String, required: true, index: true })
  city!: string;

  @Prop({ type: String, required: true })
  state!: string;

  @Prop({ type: String, required: true })
  pincode!: string;
}

export const AddressSchema = SchemaFactory.createForClass(Address);

@Schema({ _id: false })
export class GeoLocation {
  @Prop({ type: String, enum: ['Point'], default: 'Point' })
  type!: 'Point';

  @Prop({ type: [Number], required: true }) // [longitude, latitude]
  coordinates!: [number, number];
}

export const GeoLocationSchema = SchemaFactory.createForClass(GeoLocation);

@Schema({ _id: false })
export class CancellationTier {
  @Prop({ type: Number, required: true })
  hoursBeforeStart!: number;

  @Prop({ type: Number, required: true })
  refundPercent!: number;
}

export const CancellationTierSchema = SchemaFactory.createForClass(CancellationTier);

@Schema({ _id: false })
export class CancellationPolicy {
  @Prop({ type: [CancellationTierSchema], default: [] })
  tiers!: CancellationTier[];
}

export const CancellationPolicySchema = SchemaFactory.createForClass(CancellationPolicy);

@Schema({ _id: false })
export class VenueRating {
  @Prop({ type: Number, default: 0 })
  avg!: number;

  @Prop({ type: Number, default: 0 })
  count!: number;
}

export const VenueRatingSchema = SchemaFactory.createForClass(VenueRating);

@Schema({ _id: false })
export class VenuePriceRange {
  @Prop({ type: Number, default: 0 })
  minPaise!: number;

  @Prop({ type: Number, default: 0 })
  maxPaise!: number;
}

export const VenuePriceRangeSchema = SchemaFactory.createForClass(VenuePriceRange);

@Schema({ _id: false })
export class VenueWhatsAppAutomation {
  @Prop({ type: Boolean, default: true })
  notifyHostOnBooking!: boolean;

  @Prop({ type: String, default: 'th_booking_confirmed_player_v1' })
  hostTemplateName?: string;

  @Prop({ type: Boolean, default: true })
  includeQrPassLink!: boolean;

  @Prop({ type: Boolean, default: true })
  includeDirectionsLink!: boolean;

  @Prop({ type: Boolean, default: true })
  notifyAdminOnBooking!: boolean;

  @Prop({ type: [String], default: [] })
  adminNotificationPhones!: string[];

  @Prop({ type: String, default: 'th_booking_confirmed_owner_v1' })
  adminTemplateName?: string;

  @Prop({ type: Boolean, default: true })
  notifyPlayersOnBooking!: boolean;

  @Prop({ type: String, default: 'th_team_match_pass_v1' })
  playerTemplateName?: string;

  @Prop({ type: Boolean, default: true })
  sendPreMatchReminder!: boolean;

  @Prop({ type: Number, default: 120 })
  preMatchReminderMinutes!: number; // 30, 60, 120, 240

  @Prop({ type: String, default: 'th_booking_reminder_120_v1' })
  reminderTemplateName?: string;

  @Prop({ type: Boolean, default: true })
  sendPostMatchReview!: boolean;

  @Prop({ type: String, default: 'th_review_request_v1' })
  reviewTemplateName?: string;

  @Prop({ type: Boolean, default: true })
  notifyOnCancellation!: boolean;

  @Prop({ type: String, default: 'th_booking_cancelled_player_v1' })
  cancellationTemplateName?: string;
}

export const VenueWhatsAppAutomationSchema = SchemaFactory.createForClass(VenueWhatsAppAutomation);

@Schema({ _id: false })
export class VenueCustomWhatsAppTemplate {
  @Prop({ type: String, required: true })
  id!: string;

  @Prop({ type: String, required: true })
  name!: string;

  @Prop({ type: String, enum: ['UTILITY', 'MARKETING', 'AUTHENTICATION'], default: 'UTILITY' })
  category!: string;

  @Prop({ type: String, default: 'en' })
  language!: string;

  @Prop({
    type: String,
    enum: ['APPROVED', 'PENDING', 'REJECTED', 'PAUSED', 'PRE_APPROVED'],
    default: 'PENDING',
  })
  status!: string;

  @Prop({ type: [Object], default: [] })
  components!: any[];

  @Prop({ type: String })
  qualityScore?: string;

  @Prop({ type: String })
  rejectedReason?: string;

  @Prop({ type: Boolean, default: false })
  isPreApproved?: boolean;

  @Prop({ type: Boolean, default: false })
  isSyncedWithLoomiFlow?: boolean;

  @Prop({ type: Date })
  syncedAt?: Date;

  @Prop({ type: String })
  description?: string;

  @Prop({ type: Object, default: {} })
  sampleVariables?: Record<string, string>;

  @Prop({ type: Date, default: () => new Date() })
  createdAt?: Date;

  @Prop({ type: Date, default: () => new Date() })
  updatedAt?: Date;
}

export const VenueCustomWhatsAppTemplateSchema =
  SchemaFactory.createForClass(VenueCustomWhatsAppTemplate);

@Schema({ _id: false })
export class VenueWhatsAppSettings {
  @Prop({ type: Boolean, default: false })
  enabled!: boolean;

  @Prop({ type: String, trim: true })
  apiKey?: string;

  @Prop({ type: String, trim: true })
  apiSecret?: string;

  @Prop({ type: String, trim: true })
  webhookSecret?: string;

  @Prop({ type: String, trim: true })
  whatsappNumber?: string;

  @Prop({ type: String, trim: true })
  apiUrl?: string;

  @Prop({ type: VenueWhatsAppAutomationSchema, default: () => ({}) })
  automation?: VenueWhatsAppAutomation;

  @Prop({ type: [VenueCustomWhatsAppTemplateSchema], default: [] })
  customTemplates?: VenueCustomWhatsAppTemplate[];
}

export const VenueWhatsAppSettingsSchema = SchemaFactory.createForClass(VenueWhatsAppSettings);

@Schema({ timestamps: true, collection: 'venues' })
export class Venue {
  @Prop({ type: Types.ObjectId, required: true, ref: 'Tenant', index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: String, required: true, trim: true })
  name!: string;

  @Prop({ type: String, required: true, lowercase: true, trim: true, index: true })
  slug!: string;

  @Prop({ type: String, default: '' })
  description!: string;

  @Prop({ type: [String], enum: SportType, default: [] })
  sports!: SportType[];

  @Prop({ type: [String], default: [] })
  amenities!: string[];

  @Prop({ type: [String], default: [] })
  photos!: string[];

  @Prop({ type: AddressSchema, required: true })
  address!: Address;

  @Prop({ type: GeoLocationSchema, required: true })
  location!: GeoLocation;

  @Prop({ type: String, default: DEFAULT_TIMEZONE })
  timezone!: string;

  @Prop({ type: String, required: true })
  contact!: string;

  @Prop({ type: [String], default: [] })
  rules!: string[];

  @Prop({ type: CancellationPolicySchema, default: () => ({ tiers: [] }) })
  cancellationPolicy!: CancellationPolicy;

  @Prop({ type: VenueRatingSchema, default: () => ({ avg: 0, count: 0 }) })
  rating!: VenueRating;

  @Prop({ type: Number, index: true })
  minPricePaise?: number;

  @Prop({ type: VenuePriceRangeSchema })
  priceRange?: VenuePriceRange;

  @Prop({ type: [Date], default: [] })
  closedDates?: Date[];

  @Prop({ type: String })
  pausedReason?: string;

  @Prop({ type: Boolean, default: false })
  pausedBySuspension?: boolean;

  @Prop({ type: String, enum: VenueStatus, default: VenueStatus.DRAFT, index: true })
  status!: VenueStatus;

  @Prop({ type: VenueWhatsAppSettingsSchema, default: () => ({ enabled: false }) })
  whatsappSettings?: VenueWhatsAppSettings;

  @Prop({ type: Date, default: null })
  deletedAt?: Date | null;

  createdAt!: Date;
  updatedAt!: Date;
}

export const VenueSchema = SchemaFactory.createForClass(Venue);

// Indexes
VenueSchema.index({ location: '2dsphere' });
VenueSchema.index({ status: 1, 'address.city': 1 });
VenueSchema.index({ status: 1, minPricePaise: 1 });
VenueSchema.index({ status: 1, sports: 1 });
VenueSchema.index({ name: 'text', description: 'text' });
VenueSchema.index({ tenantId: 1, slug: 1 }, { unique: true });
VenueSchema.index({ tenantId: 1, status: 1 });

// Safety guard
VenueSchema.plugin(tenantGuardPlugin);
