import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

export type OwnerNotificationSettingsDocument = OwnerNotificationSettings & Document;

@Schema({ _id: false })
export class ExtraRecipient {
  @Prop({ type: String, required: true })
  name!: string;

  @Prop({ type: String, required: true })
  phone!: string;

  @Prop({ type: String, default: 'MANAGER' })
  role!: string;

  @Prop({ type: Boolean, default: false })
  whatsappConsent!: boolean;

  @Prop({ type: Date, default: Date.now })
  grantedAt!: Date;
}

export const ExtraRecipientSchema = SchemaFactory.createForClass(ExtraRecipient);

@Schema({ timestamps: true, collection: 'owner_notification_settings' })
export class OwnerNotificationSettings {
  @Prop({ type: Types.ObjectId, required: true, unique: true, ref: 'Tenant', index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true, ref: 'User' })
  ownerUserId!: Types.ObjectId;

  @Prop({ type: String })
  alertPhone?: string;

  @Prop({ type: String })
  alertEmail?: string;

  @Prop({ type: [ExtraRecipientSchema], default: [] })
  extraRecipients!: ExtraRecipient[];

  createdAt!: Date;
  updatedAt!: Date;
}

export const OwnerNotificationSettingsSchema =
  SchemaFactory.createForClass(OwnerNotificationSettings);
