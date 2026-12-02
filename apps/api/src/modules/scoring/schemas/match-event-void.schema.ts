import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';
import { appendOnlyPlugin } from '../../../common/database/plugins/append-only.plugin';
import { tenantGuardPlugin } from '../../../common/database/plugins/tenant-guard.plugin';

export type MatchEventVoidDocument = MatchEventVoid & Document;

/**
 * Tracks voided event sequences without ever mutating rows in `match_events`.
 */
@Schema({ timestamps: false, collection: 'match_event_voids' })
export class MatchEventVoid {
  @Prop({ type: Types.ObjectId, required: true, ref: 'Match' })
  matchId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: Number, required: true })
  targetSeq!: number;

  @Prop({ type: Number, required: true })
  bySeq!: number;

  @Prop({ type: String })
  reason?: string;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  createdBy?: Types.ObjectId;

  @Prop({ type: Date, required: true })
  recordedAt!: Date;
}

export const MatchEventVoidSchema = SchemaFactory.createForClass(MatchEventVoid);

MatchEventVoidSchema.plugin(appendOnlyPlugin);
MatchEventVoidSchema.plugin(tenantGuardPlugin);

MatchEventVoidSchema.index({ matchId: 1, targetSeq: 1 }, { unique: true });
MatchEventVoidSchema.index({ tenantId: 1, matchId: 1 });
