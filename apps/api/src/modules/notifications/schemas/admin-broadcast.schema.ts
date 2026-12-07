import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';
import { NotificationCategory, NotificationChannel, NotificationPriority } from '@turfhub/shared';

export type AdminBroadcastDocument = AdminBroadcast & Document;

export type AdminBroadcastTargetType = 'ALL_PLAYERS' | 'CITY' | 'PUSH_ENABLED' | 'SPECIFIC_USERS';

@Schema({ timestamps: true, collection: 'admin_broadcasts' })
export class AdminBroadcast {
  @Prop({ type: String, required: true, trim: true })
  title!: string;

  @Prop({ type: String, required: true, trim: true })
  body!: string;

  @Prop({ type: String, enum: NotificationCategory, default: NotificationCategory.PROMOTIONS })
  category!: NotificationCategory;

  @Prop({ type: String, enum: NotificationPriority, default: NotificationPriority.NORMAL })
  priority!: NotificationPriority;

  @Prop({
    type: String,
    enum: ['ALL_PLAYERS', 'CITY', 'PUSH_ENABLED', 'SPECIFIC_USERS'],
    required: true,
    index: true,
  })
  targetType!: AdminBroadcastTargetType;

  @Prop({ type: String, trim: true })
  targetCity?: string;

  @Prop({ type: [Types.ObjectId], default: [] })
  targetUserIds!: Types.ObjectId[];

  @Prop({
    type: [String],
    enum: NotificationChannel,
    default: [NotificationChannel.PUSH, NotificationChannel.INBOX],
  })
  channels!: NotificationChannel[];

  @Prop({ type: String, default: 'promotions' })
  androidChannelId!: string;

  @Prop({ type: String, trim: true })
  deepLink?: string;

  @Prop({ type: Number, default: 0 })
  targetedCount!: number;

  @Prop({ type: Number, default: 0 })
  pushCapableCount!: number;

  @Prop({ type: Number, default: 0 })
  dispatchedCount!: number;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  createdByUserId?: Types.ObjectId;

  @Prop({ type: String })
  createdByEmail?: string;

  @Prop({ type: String, enum: ['SENT', 'FAILED'], default: 'SENT' })
  status!: 'SENT' | 'FAILED';

  createdAt!: Date;
  updatedAt!: Date;
}

export const AdminBroadcastSchema = SchemaFactory.createForClass(AdminBroadcast);

AdminBroadcastSchema.index({ createdAt: -1 });
