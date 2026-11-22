import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';

export type IdempotencyKeyDocument = IdempotencyKey & Document;

@Schema({ timestamps: true, collection: 'idempotency_keys' })
export class IdempotencyKey {
  @Prop({ type: String, required: true, index: true })
  key!: string;

  @Prop({ type: String, required: true, index: true })
  scope!: string; // e.g. "booking:create", "payment:init"

  @Prop({ type: Object })
  responseSnapshot?: Record<string, any>;

  @Prop({ type: Date, required: true })
  expiresAt!: Date;

  createdAt!: Date;
  updatedAt!: Date;
}

export const IdempotencyKeySchema = SchemaFactory.createForClass(IdempotencyKey);

// Compound unique index on { key, scope }
IdempotencyKeySchema.index({ key: 1, scope: 1 }, { unique: true });

// TTL index to automatically remove expired keys
IdempotencyKeySchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
