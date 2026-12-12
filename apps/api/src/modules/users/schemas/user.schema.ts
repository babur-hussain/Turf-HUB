import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';
import { UserRole, UserStatus, TenantRole } from '@turfhub/shared';

export type UserDocument = User & Document;

@Schema({ _id: false })
export class WhatsAppConsent {
  @Prop({ type: Boolean, default: false })
  granted!: boolean;

  @Prop({ type: Date })
  grantedAt?: Date;

  @Prop({ type: String, enum: ['SIGNUP', 'BOOKING', 'SETTINGS'] })
  source?: string;

  @Prop({ type: String })
  ip?: string;

  @Prop({ type: Date })
  revokedAt?: Date;
}

export const WhatsAppConsentSchema = SchemaFactory.createForClass(WhatsAppConsent);

@Schema({ _id: false })
export class FcmTokenRecord {
  @Prop({ type: String, required: true })
  token!: string;

  @Prop({ type: Date, default: Date.now })
  lastUsedAt!: Date;

  @Prop({ type: String, enum: ['ios', 'android'] })
  platform?: string;

  @Prop({ type: String })
  appVersion?: string;

  @Prop({ type: String })
  appId?: string;

  @Prop({ type: String })
  locale?: string;

  @Prop({ type: String, enum: ['granted', 'denied', 'provisional', 'undetermined'] })
  permissionStatus?: string;

  @Prop({ type: String })
  deviceModel?: string;

  @Prop({ type: Boolean, default: true })
  supportsRichPush?: boolean;
}

export const FcmTokenRecordSchema = SchemaFactory.createForClass(FcmTokenRecord);

@Schema({ _id: false })
export class TenantMembership {
  @Prop({ type: Types.ObjectId, required: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: String, enum: TenantRole, required: true })
  role!: TenantRole;

  /** Optional venue-level scope (e.g. for STAFF assigned to specific venues) */
  @Prop({ type: [Types.ObjectId], default: [] })
  venueIds?: Types.ObjectId[];
}

export const TenantMembershipSchema = SchemaFactory.createForClass(TenantMembership);

@Schema({ timestamps: true, collection: 'users' })
export class User {
  @Prop({ type: String, required: true, unique: true, index: true })
  firebaseUid!: string;

  @Prop({ type: String, unique: true, sparse: true, index: true })
  phone?: string;

  @Prop({ type: Boolean, default: false })
  phoneVerified?: boolean;

  @Prop({ type: String, sparse: true, lowercase: true, trim: true })
  email?: string;

  @Prop({ type: Boolean, default: false })
  emailVerified?: boolean;

  @Prop({ type: String, required: true, trim: true })
  name!: string;

  @Prop({ type: String })
  avatarUrl?: string;

  @Prop({ type: [String], enum: UserRole, default: [UserRole.PLAYER] })
  roles!: UserRole[];

  @Prop({ type: [TenantMembershipSchema], default: [] })
  memberships!: TenantMembership[];

  @Prop({ type: String, enum: UserStatus, default: UserStatus.ACTIVE, index: true })
  status!: UserStatus;

  @Prop({ type: [String], default: [] })
  fcmTokens!: string[];

  @Prop({ type: [FcmTokenRecordSchema], default: [] })
  fcmTokenDetails!: FcmTokenRecord[];

  @Prop({ type: String, default: 'en' })
  locale!: string;

  @Prop({ type: WhatsAppConsentSchema, default: () => ({ granted: false }) })
  whatsappConsent!: WhatsAppConsent;

  @Prop({ type: [String], default: [] })
  preferredSports!: string[];

  @Prop({ type: String, trim: true })
  preferredCity?: string;

  @Prop({ type: String, trim: true })
  area?: string;

  @Prop({ type: String, trim: true })
  bio?: string;

  @Prop({ type: String, trim: true })
  dateOfBirth?: string;

  @Prop({ type: String, enum: ['MALE', 'FEMALE', 'NON_BINARY', 'PREFER_NOT_TO_SAY'] })
  gender?: 'MALE' | 'FEMALE' | 'NON_BINARY' | 'PREFER_NOT_TO_SAY';

  @Prop({ type: String, enum: ['BEGINNER', 'INTERMEDIATE', 'COMPETITIVE', 'PRO'] })
  skillLevel?: 'BEGINNER' | 'INTERMEDIATE' | 'COMPETITIVE' | 'PRO';

  @Prop({ type: String, trim: true })
  playingPosition?: string;

  @Prop({ type: Number })
  jerseyNumber?: number;

  @Prop({ type: String, enum: ['MORNING', 'AFTERNOON', 'EVENING', 'NIGHT', 'ANY'] })
  preferredTimeSlot?: 'MORNING' | 'AFTERNOON' | 'EVENING' | 'NIGHT' | 'ANY';

  @Prop({ type: String, trim: true })
  emergencyContactName?: string;

  @Prop({ type: String, trim: true })
  emergencyContactPhone?: string;

  @Prop({ type: [Types.ObjectId], ref: 'Venue', default: [] })
  favoriteVenueIds!: Types.ObjectId[];

  @Prop({ type: Date })
  lastLoginAt?: Date;

  @Prop({ type: Date, default: null })
  deletedAt?: Date | null;

  createdAt!: Date;
  updatedAt!: Date;
}

export const UserSchema = SchemaFactory.createForClass(User);
UserSchema.index({ 'memberships.tenantId': 1 });
