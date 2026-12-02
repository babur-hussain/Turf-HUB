import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Schema as MongooseSchema, Types } from 'mongoose';
import { appendOnlyPlugin } from '../../../common/database/plugins/append-only.plugin';
import { tenantGuardPlugin } from '../../../common/database/plugins/tenant-guard.plugin';

export type MatchEventDocument = MatchEvent & Document;

@Schema({ timestamps: false, collection: 'match_events' })
export class MatchEvent {
  @Prop({ type: Types.ObjectId, required: true, ref: 'Match' })
  matchId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: Number, required: true })
  seq!: number;

  @Prop({ type: String, required: true })
  eventId!: string;

  @Prop({ type: String, required: true })
  type!: string;

  @Prop({ type: MongooseSchema.Types.Mixed, default: {} })
  payload!: Record<string, unknown>;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  actorUserId?: Types.ObjectId;

  @Prop({ type: Date, required: true })
  recordedAt!: Date;

  @Prop({ type: Date })
  clientAt?: Date;

  @Prop({ type: Number })
  replacesSeq?: number;

  @Prop({ type: Number, default: 1 })
  schemaVersion!: number;
}

export const MatchEventSchema = SchemaFactory.createForClass(MatchEvent);

// Strictly enforce append-only immutability & multi-tenant safety; NO TTL index
MatchEventSchema.plugin(appendOnlyPlugin);
MatchEventSchema.plugin(tenantGuardPlugin);

MatchEventSchema.index({ matchId: 1, seq: 1 }, { unique: true });
MatchEventSchema.index({ matchId: 1, eventId: 1 }, { unique: true });
MatchEventSchema.index({ tenantId: 1, matchId: 1, seq: 1 });
