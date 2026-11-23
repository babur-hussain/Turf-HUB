import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';
import { NotificationCategory, NotificationPriority } from '@turfhub/shared';

export type NotificationDocument = Notification & Document;

@Schema({ timestamps: true, collection: 'notifications' })
export class Notification {
  @Prop({ type: Types.ObjectId, required: true, ref: 'User', index: true })
  userId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Tenant', sparse: true, index: true })
  tenantId?: Types.ObjectId;

  @Prop({ type: String, required: true })
  eventKey!: string;

  @Prop({ type: String, required: true })
  templateKey!: string;

  @Prop({ type: String, enum: NotificationCategory, default: NotificationCategory.BOOKINGS })
  category!: NotificationCategory;

  @Prop({ type: String, enum: NotificationPriority, default: NotificationPriority.NORMAL })
  priority!: NotificationPriority;

  @Prop({ type: String, required: true })
  title!: string;

  @Prop({ type: String, required: true })
  body!: string;

  @Prop({ type: Object, default: () => ({}) })
  data!: Record<string, any>;

  @Prop({ type: Boolean, default: false, index: true })
  read!: boolean;

  @Prop({ type: Date })
  readAt?: Date;

  @Prop({ type: Date, required: true, index: { expireAfterSeconds: 0 } })
  expiresAt!: Date;

  createdAt!: Date;
  updatedAt!: Date;
}

export const NotificationSchema = SchemaFactory.createForClass(Notification);

NotificationSchema.index({ userId: 1, read: 1, createdAt: -1 });
NotificationSchema.index({ userId: 1, tenantId: 1, createdAt: -1 });
