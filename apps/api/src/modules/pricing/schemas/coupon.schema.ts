import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';
import { CouponDiscountType } from '@turfhub/shared';
import { tenantGuardPlugin } from '../../../common/database/plugins/tenant-guard.plugin';

export type CouponDocument = Coupon & Document;

@Schema({ timestamps: true, collection: 'coupons' })
export class Coupon {
  @Prop({ type: Types.ObjectId, required: true, ref: 'Tenant', index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: String, required: true, uppercase: true, trim: true })
  code!: string;

  @Prop({ type: String, enum: CouponDiscountType, required: true })
  discountType!: CouponDiscountType;

  @Prop({ type: Number, required: true }) // Integer paise for FLAT_PAISE or percent for PERCENTAGE
  discountValue!: number;

  @Prop({ type: Number, default: 0 }) // Integer paise
  minOrderPaise!: number;

  @Prop({ type: Number }) // Integer paise max limit for percentage coupons
  maxDiscountPaise?: number;

  @Prop({ type: Date, required: true })
  validFrom!: Date;

  @Prop({ type: Date, required: true })
  validTo!: Date;

  @Prop({ type: Number, default: 100 })
  usageLimit!: number;

  @Prop({ type: Number, default: 0 })
  usedCount!: number;

  @Prop({ type: Number, default: 1 })
  perUserLimit!: number;

  @Prop({ type: Boolean, default: false })
  firstMatchOnly!: boolean;

  @Prop({ type: [Types.ObjectId], default: [] })
  redeemedByUserIds!: Types.ObjectId[];

  @Prop({ type: Boolean, default: true, index: true })
  active!: boolean;

  createdAt!: Date;
  updatedAt!: Date;
}

export const CouponSchema = SchemaFactory.createForClass(Coupon);

// Compound unique index per tenant
CouponSchema.index({ tenantId: 1, code: 1 }, { unique: true });

// Safety guard
CouponSchema.plugin(tenantGuardPlugin);
