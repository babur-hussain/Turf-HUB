import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

export type WebhookEventDocument = WebhookEvent & Document;

@Schema({ timestamps: true, collection: 'webhook_events' })
export class WebhookEvent {
  @Prop({ type: String, required: true, default: 'RAZORPAY', index: true })
  gateway!: string;

  @Prop({ type: String, required: true, unique: true, index: true })
  gatewayEventId!: string;

  @Prop({ type: String, required: true, index: true })
  eventType!: string; // e.g. "payment.captured", "order.paid"

  @Prop({ type: Object, required: true })
  payload!: Record<string, any>;

  @Prop({
    type: String,
    enum: ['PROCESSING', 'PROCESSED', 'FAILED'],
    default: 'PROCESSING',
    index: true,
  })
  status!: 'PROCESSING' | 'PROCESSED' | 'FAILED';

  @Prop({ type: Number, default: 1 })
  attempts!: number;

  @Prop({ type: Date, default: () => new Date() })
  lockedAt?: Date;

  @Prop({ type: String })
  lastError?: string;

  @Prop({ type: Date, default: () => new Date(), index: true })
  processedAt!: Date;

  createdAt!: Date;
  updatedAt!: Date;
}

export const WebhookEventSchema = SchemaFactory.createForClass(WebhookEvent);

// Indexes
WebhookEventSchema.index({ gateway: 1, eventType: 1, processedAt: -1 });
