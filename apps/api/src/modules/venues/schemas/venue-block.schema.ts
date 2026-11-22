import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';
import { BlockRecurrenceType } from '@turfhub/shared';
import { tenantGuardPlugin } from '../../../common/database/plugins/tenant-guard.plugin';

export type VenueBlockDocument = VenueBlock & Document;

@Schema({ _id: false })
export class BlockRecurrence {
  @Prop({ type: String, enum: BlockRecurrenceType, default: BlockRecurrenceType.NONE })
  type!: BlockRecurrenceType;

  @Prop({ type: Date })
  until?: Date;
}

export const BlockRecurrenceSchema = SchemaFactory.createForClass(BlockRecurrence);

@Schema({ timestamps: true, collection: 'venue_blocks' })
export class VenueBlock {
  @Prop({ type: Types.ObjectId, required: true, ref: 'Tenant', index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true, ref: 'Venue', index: true })
  venueId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true, ref: 'Ground', index: true })
  groundId!: Types.ObjectId;

  @Prop({ type: Date, required: true, index: true })
  from!: Date;

  @Prop({ type: Date, required: true, index: true })
  to!: Date;

  @Prop({ type: String, required: true })
  reason!: string;

  @Prop({ type: BlockRecurrenceSchema, default: () => ({ type: BlockRecurrenceType.NONE }) })
  recurrence!: BlockRecurrence;

  createdAt!: Date;
  updatedAt!: Date;
}

export const VenueBlockSchema = SchemaFactory.createForClass(VenueBlock);

VenueBlockSchema.index({ tenantId: 1, groundId: 1 });
VenueBlockSchema.index({ groundId: 1, from: 1, to: 1 });

VenueBlockSchema.plugin(tenantGuardPlugin);
