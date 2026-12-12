import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';
import { DeliveryStatus, NotificationChannel, NotificationPriority } from '@turfhub/shared';

export type DeliveryDocument = Delivery & Document;

@Schema({ _id: false })
export class DeliveryError {
  @Prop({ type: String, required: true })
  code!: string;

  @Prop({ type: String, required: true })
  message!: string;

  @Prop({ type: Object })
  details?: Record<string, any>;

  @Prop({ type: Date, default: Date.now })
  at!: Date;
}

export const DeliveryErrorSchema = SchemaFactory.createForClass(DeliveryError);

@Schema({ timestamps: true, collection: 'deliveries' })
export class Delivery {
  @Prop({ type: Types.ObjectId, ref: 'Notification', sparse: true, index: true })
  notificationId?: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'User', sparse: true, index: true })
  userId?: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Tenant', sparse: true, index: true })
  tenantId?: Types.ObjectId;

  @Prop({ type: String, enum: NotificationChannel, required: true })
  channel!: NotificationChannel;

  @Prop({ type: String, required: true })
  recipient!: string;

  @Prop({ type: String, required: true })
  templateKey!: string;

  @Prop({ type: String, enum: NotificationPriority, default: NotificationPriority.NORMAL })
  priority!: NotificationPriority;

  @Prop({ type: String, enum: DeliveryStatus, default: DeliveryStatus.QUEUED, index: true })
  status!: DeliveryStatus;

  @Prop({ type: String, sparse: true, index: true })
  providerMessageId?: string;

  @Prop({ type: Number, default: 0 })
  attempts!: number;

  @Prop({ type: Date })
  lastAttemptAt?: Date;

  @Prop({ type: DeliveryErrorSchema })
  error?: DeliveryError;

  @Prop({ type: String, required: true })
  dedupeKey!: string;

  @Prop({ type: Object, default: () => ({}) })
  data!: Record<string, any>;

  createdAt!: Date;
  updatedAt!: Date;
}

export const DeliverySchema = SchemaFactory.createForClass(Delivery);

// Enforce that replayed events never send twice: dedupeKey + channel + recipient must be strictly unique
DeliverySchema.index({ dedupeKey: 1, channel: 1, recipient: 1 }, { unique: true });
DeliverySchema.index({ status: 1, createdAt: -1 });
DeliverySchema.index({ status: 1, attempts: 1, createdAt: 1 });
DeliverySchema.index({ userId: 1, createdAt: -1 });
DeliverySchema.index({ userId: 1, channel: 1, createdAt: -1 });
