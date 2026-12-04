import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

export type MatchFollowDocument = MatchFollow & Document;

export type FollowGranularity = 'ALL_EVENTS' | 'MILESTONES' | 'RESULT_ONLY';

@Schema({ timestamps: true, collection: 'match_follows' })
export class MatchFollow {
  @Prop({ type: Types.ObjectId, required: true, ref: 'User', index: true })
  userId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true, ref: 'Match', index: true })
  matchId!: Types.ObjectId;

  @Prop({
    type: String,
    enum: ['ALL_EVENTS', 'MILESTONES', 'RESULT_ONLY'],
    default: 'MILESTONES',
  })
  granularity!: FollowGranularity;

  @Prop({ type: Boolean, default: false })
  muted!: boolean;
}

export const MatchFollowSchema = SchemaFactory.createForClass(MatchFollow);
MatchFollowSchema.index({ userId: 1, matchId: 1 }, { unique: true });
MatchFollowSchema.index({ matchId: 1, muted: 1 });
