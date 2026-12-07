import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';
import { tenantGuardPlugin } from '../../../common/database/plugins/tenant-guard.plugin';

export type SlotWaitlistDocument = SlotWaitlist & Document;

export type SlotWaitlistStatus = 'WAITING' | 'NOTIFIED' | 'CANCELLED';

@Schema({ timestamps: true, collection: 'slot_waitlists' })
export class SlotWaitlist {
  @Prop({ type: Types.ObjectId, required: true, ref: 'Tenant', index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true, ref: 'Venue', index: true })
  venueId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true, ref: 'Ground', index: true })
  groundId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true, ref: 'Slot', index: true })
  slotId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true, ref: 'User', index: true })
  userId!: Types.ObjectId;

  @Prop({ type: Date, required: true })
  slotStartTime!: Date;

  @Prop({ type: Date, required: true })
  slotEndTime!: Date;

  @Prop({
    type: String,
    enum: ['WAITING', 'NOTIFIED', 'CANCELLED'],
    default: 'WAITING',
    index: true,
  })
  status!: SlotWaitlistStatus;

  @Prop({ type: Date })
  notifiedAt?: Date;

  createdAt!: Date;
  updatedAt!: Date;
}

export const SlotWaitlistSchema = SchemaFactory.createForClass(SlotWaitlist);

SlotWaitlistSchema.index({ slotId: 1, userId: 1 }, { unique: true });
SlotWaitlistSchema.index({ tenantId: 1, slotId: 1, status: 1 });
SlotWaitlistSchema.index({ userId: 1, venueId: 1, status: 1 });

SlotWaitlistSchema.plugin(tenantGuardPlugin);
