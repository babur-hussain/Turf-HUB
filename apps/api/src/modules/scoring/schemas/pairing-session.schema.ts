import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

export type PairingSessionDocument = PairingSession & Document;

@Schema({ timestamps: true, collection: 'pairing_sessions' })
export class PairingSession {
  @Prop({ type: String, required: true, unique: true, index: true })
  code!: string;

  @Prop({ type: String, required: true })
  deviceSecretHash!: string;

  @Prop({ type: String, enum: ['PENDING', 'CLAIMED', 'EXPIRED'], default: 'PENDING' })
  status!: 'PENDING' | 'CLAIMED' | 'EXPIRED';

  @Prop({ type: Types.ObjectId, ref: 'TvDisplay' })
  displayId?: Types.ObjectId;

  @Prop({ type: Date, required: true })
  expiresAt!: Date;
}

export const PairingSessionSchema = SchemaFactory.createForClass(PairingSession);
PairingSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
