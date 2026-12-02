import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Schema as MongooseSchema, Types } from 'mongoose';
import { tenantGuardPlugin } from '../../../common/database/plugins/tenant-guard.plugin';

export type MatchDocument = Match & Document;

export enum MatchVisibility {
  PRIVATE = 'PRIVATE',
  PARTICIPANTS = 'PARTICIPANTS',
  LINK = 'LINK',
  PUBLIC = 'PUBLIC',
}

export enum ClaimStatus {
  UNCLAIMED = 'UNCLAIMED',
  CLAIMED = 'CLAIMED',
  DECLINED = 'DECLINED',
}

@Schema({ _id: false })
export class MatchRuleset {
  @Prop({ type: String, required: true })
  packId!: string;

  @Prop({ type: String, required: true })
  packVersion!: string;

  @Prop({ type: String, enum: ['QUICK', 'STANDARD', 'DETAILED'] })
  depth?: 'QUICK' | 'STANDARD' | 'DETAILED';

  @Prop({ type: MongooseSchema.Types.Mixed, required: true })
  config!: Record<string, unknown>;
}
export const MatchRulesetSchema = SchemaFactory.createForClass(MatchRuleset);

@Schema({ _id: false })
export class MatchTeam {
  @Prop({ type: String, required: true })
  teamId!: string;

  @Prop({ type: String, required: true, trim: true })
  name!: string;

  @Prop({ type: String, required: true, trim: true })
  shortName!: string;

  @Prop({ type: String })
  colour?: string;
}
export const MatchTeamSchema = SchemaFactory.createForClass(MatchTeam);

@Schema({ _id: false })
export class MatchParticipant {
  @Prop({ type: String, required: true })
  participantId!: string;

  @Prop({ type: String, required: true, trim: true })
  displayName!: string;

  @Prop({ type: String, required: true })
  teamId!: string;

  @Prop({ type: String })
  role?: string;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  userId?: Types.ObjectId;

  @Prop({ type: String, enum: ClaimStatus, default: ClaimStatus.UNCLAIMED })
  claimStatus!: ClaimStatus;

  @Prop({ type: String })
  claimCodeHash?: string;

  @Prop({ type: Date })
  claimCodeExpiresAt?: Date;

  @Prop({ type: Boolean, default: true })
  isGuest!: boolean;

  @Prop({ type: Boolean, default: false })
  isMinor!: boolean;

  @Prop({ type: Boolean, default: false })
  anonymised?: boolean;

  @Prop({ type: Boolean, default: false })
  removed?: boolean;

  @Prop({ type: Boolean, default: false })
  flaggedProfanity?: boolean;
}
export const MatchParticipantSchema = SchemaFactory.createForClass(MatchParticipant);

@Schema({ _id: false })
export class ScorerLease {
  @Prop({ type: Types.ObjectId, ref: 'User' })
  userId?: Types.ObjectId;

  @Prop({ type: Date })
  expiresAt?: Date;
}
export const ScorerLeaseSchema = SchemaFactory.createForClass(ScorerLease);

@Schema({ timestamps: true, collection: 'matches' })
export class Match {
  @Prop({ type: Types.ObjectId, required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true, ref: 'Venue' })
  venueId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true, ref: 'Ground' })
  groundId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Booking' })
  bookingId?: Types.ObjectId;

  @Prop({ type: String, required: true, index: true })
  sport!: string;

  @Prop({ type: String })
  variant?: string;

  @Prop({ type: MatchRulesetSchema, required: true })
  ruleset!: MatchRuleset;

  @Prop({ type: String, trim: true })
  title?: string;

  @Prop({
    type: String,
    enum: ['SCHEDULED', 'LIVE', 'PAUSED', 'COMPLETED', 'ABANDONED', 'CANCELLED'],
    default: 'SCHEDULED',
    index: true,
  })
  status!: 'SCHEDULED' | 'LIVE' | 'PAUSED' | 'COMPLETED' | 'ABANDONED' | 'CANCELLED';

  @Prop({ type: Date, required: true })
  scheduledAt!: Date;

  @Prop({ type: Date })
  startedAt?: Date;

  @Prop({ type: Date })
  endedAt?: Date;

  @Prop({ type: [MatchTeamSchema], required: true })
  teams!: MatchTeam[];

  @Prop({ type: [MatchParticipantSchema], default: [] })
  participants!: MatchParticipant[];

  @Prop({
    type: String,
    enum: MatchVisibility,
    default: MatchVisibility.LINK,
  })
  visibility!: MatchVisibility;

  @Prop({ type: String })
  shareTokenHash?: string;

  @Prop({ type: [Types.ObjectId], default: [] })
  scorers!: Types.ObjectId[];

  @Prop({ type: ScorerLeaseSchema, default: () => ({}) })
  scorerLease?: ScorerLease;

  @Prop({ type: Number, default: 0 })
  lastSeq!: number;

  @Prop({ type: Number, default: 1 })
  stateVersion!: number;

  @Prop({ type: MongooseSchema.Types.Mixed })
  state?: Record<string, unknown>;

  @Prop({ type: MongooseSchema.Types.Mixed })
  result?: Record<string, unknown>;

  @Prop({ type: Number, default: 0 })
  revision!: number;

  @Prop({ type: Boolean, default: false })
  isHidden!: boolean;

  @Prop({ type: String })
  hiddenReason?: string;

  @Prop({ type: Types.ObjectId })
  hiddenBy?: Types.ObjectId;

  @Prop({ type: Date })
  hiddenAt?: Date;

  @Prop({ type: Boolean, default: false })
  flaggedNames!: boolean;

  @Prop({ type: [String], default: [] })
  flagReasons!: string[];

  @Prop({ type: String })
  archivedEventsS3Key?: string;

  @Prop({ type: Date })
  archivedAt?: Date;

  @Prop({ type: Types.ObjectId, required: true, ref: 'User' })
  createdBy!: Types.ObjectId;

  createdAt!: Date;
  updatedAt!: Date;
}

export const MatchSchema = SchemaFactory.createForClass(Match);

MatchSchema.plugin(tenantGuardPlugin);

MatchSchema.index({ tenantId: 1, venueId: 1, status: 1, scheduledAt: -1 });
MatchSchema.index({ bookingId: 1 }, { sparse: true });
MatchSchema.index({ sport: 1, status: 1 });
MatchSchema.index({ 'participants.userId': 1 }, { sparse: true });
MatchSchema.index({ shareTokenHash: 1 }, { unique: true, sparse: true });
MatchSchema.index({ visibility: 1, status: 1, isHidden: 1, scheduledAt: -1 });
