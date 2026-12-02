import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Schema as MongooseSchema, Types } from 'mongoose';
import { tenantGuardPlugin } from '../../../common/database/plugins/tenant-guard.plugin';

export type MatchSnapshotDocument = MatchSnapshot & Document;

@Schema({ timestamps: { createdAt: true, updatedAt: false }, collection: 'match_snapshots' })
export class MatchSnapshot {
  @Prop({ type: Types.ObjectId, required: true, ref: 'Match' })
  matchId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: Number, required: true })
  seq!: number;

  @Prop({ type: MongooseSchema.Types.Mixed, required: true })
  state!: Record<string, unknown>;

  @Prop({ type: String, required: true })
  packVersion!: string;

  createdAt!: Date;
}

export const MatchSnapshotSchema = SchemaFactory.createForClass(MatchSnapshot);

MatchSnapshotSchema.plugin(tenantGuardPlugin);

MatchSnapshotSchema.index({ matchId: 1, seq: -1 }, { unique: true });
MatchSnapshotSchema.index({ tenantId: 1, matchId: 1, seq: -1 });
