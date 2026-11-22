import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';
import { SlotStatus } from '@turfhub/shared';
import { tenantGuardPlugin } from '../../../common/database/plugins/tenant-guard.plugin';

export type SlotDocument = Slot & Document;

@Schema({ timestamps: true, collection: 'slots' })
export class Slot {
  @Prop({ type: Types.ObjectId, required: true, ref: 'Tenant', index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true, ref: 'Venue', index: true })
  venueId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true, ref: 'Ground', index: true })
  groundId!: Types.ObjectId;

  @Prop({ type: Date, required: true })
  startTime!: Date;

  @Prop({ type: Date, required: true })
  endTime!: Date;

  @Prop({ type: String, enum: SlotStatus, default: SlotStatus.AVAILABLE, index: true })
  status!: SlotStatus;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  heldByUserId?: Types.ObjectId;

  @Prop({ type: Date, index: true })
  heldUntil?: Date;

  @Prop({ type: Types.ObjectId, ref: 'Booking' })
  bookingId?: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'VenueBlock', index: true })
  blockId?: Types.ObjectId;

  @Prop({ type: String })
  blockReason?: string;

  createdAt!: Date;
  updatedAt!: Date;
}

export const SlotSchema = SchemaFactory.createForClass(Slot);

// CRITICAL INDEX: unique compound index on { groundId: 1, startTime: 1 }
SlotSchema.index({ groundId: 1, startTime: 1 }, { unique: true });
SlotSchema.index({ venueId: 1, status: 1, startTime: 1 });
SlotSchema.index({ groundId: 1, status: 1, startTime: 1 });
SlotSchema.index({ status: 1, heldUntil: 1 });
SlotSchema.index({ tenantId: 1, venueId: 1, startTime: 1 });

// Safety guard
SlotSchema.plugin(tenantGuardPlugin);
