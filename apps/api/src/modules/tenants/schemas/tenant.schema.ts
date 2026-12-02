import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';
import {
  BusinessType,
  GatewayFeePolicy,
  KycStatus,
  RazorpayOnboardingStatus,
  SettlementMode,
  TenantStatus,
  DEFAULT_COMMISSION_BPS,
} from '@turfhub/shared';

export type TenantDocument = Tenant & Document;

@Schema({ _id: false })
export class KycDocumentItem {
  @Prop({ type: String, required: true })
  type!: string;

  @Prop({ type: String, required: true })
  s3Key!: string;

  @Prop({ type: String })
  contentType?: string;

  @Prop({ type: Number })
  sizeBytes?: number;

  @Prop({ type: Date, default: () => new Date() })
  uploadedAt!: Date;
}

export const KycDocumentItemSchema = SchemaFactory.createForClass(KycDocumentItem);

@Schema({ _id: false })
export class TenantKyc {
  @Prop({ type: String, enum: KycStatus, default: KycStatus.NOT_STARTED })
  status!: KycStatus;

  @Prop({ type: String })
  panLast4?: string;

  @Prop({ type: String })
  gstin?: string;

  @Prop({ type: String })
  bankAccountLast4?: string;

  @Prop({ type: [KycDocumentItemSchema], default: [] })
  documents!: KycDocumentItem[];

  @Prop({ type: String })
  rejectionReason?: string;
}

export const TenantKycSchema = SchemaFactory.createForClass(TenantKyc);

@Schema({ _id: false })
export class TenantRazorpay {
  @Prop({ type: String })
  linkedAccountId?: string;

  @Prop({
    type: String,
    enum: RazorpayOnboardingStatus,
    default: RazorpayOnboardingStatus.NOT_STARTED,
  })
  onboardingStatus!: RazorpayOnboardingStatus;

  @Prop({ type: Date })
  activatedAt?: Date;
}

export const TenantRazorpaySchema = SchemaFactory.createForClass(TenantRazorpay);

@Schema({ _id: false })
export class TenantAgreement {
  @Prop({ type: String, required: true })
  version!: string;

  @Prop({ type: Date, required: true, default: () => new Date() })
  acceptedAt!: Date;

  @Prop({ type: Types.ObjectId, required: true, ref: 'User' })
  acceptedByUserId!: Types.ObjectId;

  @Prop({ type: String })
  ip?: string;
}

export const TenantAgreementSchema = SchemaFactory.createForClass(TenantAgreement);

@Schema({ _id: false })
export class TenantAddress {
  @Prop({ type: String })
  line1?: string;

  @Prop({ type: String })
  line2?: string;

  @Prop({ type: String, required: true })
  city!: string;

  @Prop({ type: String, required: true })
  state!: string;

  @Prop({ type: String })
  pincode?: string;
}

export const TenantAddressSchema = SchemaFactory.createForClass(TenantAddress);

@Schema({ _id: false })
export class TenantFeatures {
  @Prop({ type: Boolean, default: true })
  scoring!: boolean;
}

export const TenantFeaturesSchema = SchemaFactory.createForClass(TenantFeatures);

@Schema({ timestamps: true, collection: 'tenants' })
export class Tenant {
  @Prop({ type: Types.ObjectId, required: true, ref: 'User', index: true })
  ownerUserId!: Types.ObjectId;

  @Prop({ type: String, required: true, trim: true })
  businessName!: string;

  @Prop({
    type: String,
    enum: BusinessType,
    default: BusinessType.PROPRIETORSHIP,
  })
  businessType!: BusinessType;

  @Prop({ type: String, required: true, unique: true, lowercase: true, trim: true, index: true })
  slug!: string;

  @Prop({ type: String, required: true })
  contactPhone!: string;

  @Prop({ type: String, required: true, lowercase: true, trim: true })
  contactEmail!: string;

  @Prop({ type: TenantAddressSchema, required: true })
  address!: TenantAddress;

  @Prop({ type: TenantAgreementSchema, required: true })
  agreement!: TenantAgreement;

  @Prop({
    type: TenantKycSchema,
    default: () => ({ status: KycStatus.NOT_STARTED, documents: [] }),
  })
  kyc!: TenantKyc;

  @Prop({
    type: TenantRazorpaySchema,
    default: () => ({ onboardingStatus: RazorpayOnboardingStatus.NOT_STARTED }),
  })
  razorpay!: TenantRazorpay;

  @Prop({ type: Number, default: DEFAULT_COMMISSION_BPS })
  commissionBps!: number;

  @Prop({ type: String, enum: GatewayFeePolicy, default: GatewayFeePolicy.OWNER_BEARS })
  gatewayFeePolicy!: GatewayFeePolicy;

  @Prop({ type: String, enum: SettlementMode, default: SettlementMode.AFTER_SLOT })
  settlementMode!: SettlementMode;

  @Prop({ type: Number, default: 0 })
  settlementDelayDays!: number;

  @Prop({ type: String, enum: TenantStatus, default: TenantStatus.PENDING, index: true })
  status!: TenantStatus;

  @Prop({
    type: TenantFeaturesSchema,
    default: () => ({ scoring: true }),
  })
  features!: TenantFeatures;

  @Prop({ type: Date, default: null })
  deletedAt?: Date | null;

  createdAt!: Date;
  updatedAt!: Date;
}

export const TenantSchema = SchemaFactory.createForClass(Tenant);

// Indexes
TenantSchema.index({ 'razorpay.linkedAccountId': 1 }, { unique: true, sparse: true });
TenantSchema.index({ status: 1, 'kyc.status': 1 });
TenantSchema.index({ 'address.city': 1, status: 1 });
