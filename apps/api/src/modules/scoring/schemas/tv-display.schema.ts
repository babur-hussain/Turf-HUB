import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';
import { tenantGuardPlugin } from '../../../common/database/plugins/tenant-guard.plugin';

export type TvDisplayDocument = TvDisplay & Document;

export type TvDisplayMode = 'AUTO' | 'PINNED' | 'IDLE';
export type TvDisplayTheme = 'dark' | 'light' | 'high-contrast';
export type TvDisplayLang = 'en' | 'hi';

@Schema({ timestamps: true, collection: 'tv_displays' })
export class TvDisplay {
  @Prop({ type: Types.ObjectId, required: true, index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true, ref: 'Venue', index: true })
  venueId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Ground' })
  groundId?: Types.ObjectId;

  @Prop({ type: String, required: true, trim: true, maxlength: 80 })
  name!: string;

  @Prop({ type: String, enum: ['AUTO', 'PINNED', 'IDLE'], default: 'AUTO' })
  mode!: TvDisplayMode;

  @Prop({ type: Types.ObjectId, ref: 'Match' })
  pinnedMatchId?: Types.ObjectId;

  @Prop({ type: String, enum: ['dark', 'light', 'high-contrast'], default: 'dark' })
  theme!: TvDisplayTheme;

  @Prop({ type: String, enum: ['en', 'hi'], default: 'en' })
  lang!: TvDisplayLang;

  @Prop({ type: String, required: true, unique: true })
  deviceTokenHash!: string;

  @Prop({ type: Boolean, default: false, index: true })
  revoked!: boolean;

  @Prop({ type: Date })
  lastSeenAt?: Date;

  @Prop({ type: Date, required: true })
  pairedAt!: Date;

  @Prop({ type: Types.ObjectId, required: true, ref: 'User' })
  pairedByUserId!: Types.ObjectId;
}

export const TvDisplaySchema = SchemaFactory.createForClass(TvDisplay);
TvDisplaySchema.plugin(tenantGuardPlugin);
TvDisplaySchema.index({ tenantId: 1, revoked: 1, venueId: 1 });
