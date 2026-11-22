import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

export type IdempotencyKeyDocument = IdempotencyKey & Document;

@Schema({ timestamps: true, collection: 'idempotency_keys' })
export class IdempotencyKey {
  @Prop({ type: Types.ObjectId, required: false, index: true })
  userId?: Types.ObjectId;

  @Prop({ type: String, required: true, index: true })
  key!: string;

  @Prop({ type: String, required: true })
  requestPath!: string;

  @Prop({ type: String, required: true })
  requestHash!: string;

  @Prop({ type: Number })
  statusCode?: number;

  @Prop({ type: Object })
  responseBody?: any;

  @Prop({ type: Date, required: true })
  lockedAt!: Date;

  @Prop({ type: Date, expires: 86400, default: () => new Date() }) // 24-hour TTL
  createdAt!: Date;
}

export const IdempotencyKeySchema = SchemaFactory.createForClass(IdempotencyKey);

// Enforce unique (userId + key) combination
IdempotencyKeySchema.index({ userId: 1, key: 1 }, { unique: true });
