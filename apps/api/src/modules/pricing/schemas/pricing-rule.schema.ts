import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';
import { DayType } from '@turfhub/shared';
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

  @Prop({ type: Number, default: 0 })
  priority!: number;

  @Prop({ type: String, enum: DayType, default: DayType.ALL })
  dayType!: DayType;

  @Prop({ type: [Date], default: [] })
  dates!: Date[];

  @Prop({ type: String, required: true, match: /^([01]\d|2[0-3]):([0-5]\d)$/ }) // "HH:mm"
  startTime!: string;

  @Prop({ type: String, required: true, match: /^([01]\d|2[0-3]):([0-5]\d)$/ }) // "HH:mm"
  endTime!: string;

  @Prop({ type: Number, required: true }) // Integer paise
  pricePaise!: number;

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
PricingRuleSchema.index({ groundId: 1, dayType: 1, priority: -1 });

// Safety guard
PricingRuleSchema.plugin(tenantGuardPlugin);
