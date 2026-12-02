import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

export type AdminSettingDocument = AdminSetting & Document;

export const ADMIN_SETTINGS_GLOBAL_KEY = 'global';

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

  @Prop({ type: Types.ObjectId, ref: 'User' })
  updatedBy?: Types.ObjectId;

  updatedAt?: Date;
}

export const AdminSettingSchema = SchemaFactory.createForClass(AdminSetting);
