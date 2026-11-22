import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';
import { UserRole, UserStatus, TenantRole } from '@turfhub/shared';

export type UserDocument = User & Document;

@Schema({ _id: false })
export class TenantMembership {
  @Prop({ type: Types.ObjectId, required: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: String, enum: TenantRole, required: true })
  role!: TenantRole;
}

export const TenantMembershipSchema = SchemaFactory.createForClass(TenantMembership);

@Schema({ timestamps: true, collection: 'users' })
export class User {
  @Prop({ type: String, required: true, unique: true, index: true })
  firebaseUid!: string;

  @Prop({ type: String, unique: true, sparse: true, index: true })
  phone?: string;

  @Prop({ type: String, sparse: true, lowercase: true, trim: true })
  email?: string;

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

  @Prop({ type: [String], default: [] })
  preferredSports!: string[];

  @Prop({ type: String, trim: true })
  preferredCity?: string;

  @Prop({ type: Date })
  lastLoginAt?: Date;

  @Prop({ type: Date, default: null })
  deletedAt?: Date | null;

  createdAt!: Date;
  updatedAt!: Date;
}

export const UserSchema = SchemaFactory.createForClass(User);
UserSchema.index({ 'memberships.tenantId': 1 });
