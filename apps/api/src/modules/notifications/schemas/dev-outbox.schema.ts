import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';
import { NotificationChannel } from '@turfhub/shared';

export type DevOutboxDocument = DevOutbox & Document;

@Schema({ timestamps: true, collection: 'dev_outbox' })
export class DevOutbox {
  @Prop({ type: String, enum: NotificationChannel, required: true, index: true })
  channel!: NotificationChannel;

  @Prop({ type: String, required: true, index: true })
  recipient!: string;

  @Prop({ type: String, required: true })
  templateKey!: string;

  @Prop({ type: String, default: 'en' })
  language!: string;

  @Prop({ type: String })
  subject?: string;

  @Prop({ type: String })
  title?: string;

  @Prop({ type: String, required: true })
  body!: string;

  @Prop({ type: Object, default: () => ({}) })
  payload!: Record<string, any>;

  @Prop({ type: String, required: true, index: true })
  dedupeKey!: string;

  createdAt!: Date;
  updatedAt!: Date;
}

export const DevOutboxSchema = SchemaFactory.createForClass(DevOutbox);
DevOutboxSchema.index({ createdAt: -1 });
