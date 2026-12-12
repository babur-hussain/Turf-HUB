import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';
import { tenantGuardPlugin } from '../../../common/database/plugins/tenant-guard.plugin';

export type ReviewDocument = Review & Document;

@Schema({ timestamps: true, collection: 'reviews' })
export class Review {
  @Prop({ type: Types.ObjectId, required: true, ref: 'Tenant', index: true })
  tenantId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true, ref: 'Venue', index: true })
  venueId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true, ref: 'Booking', unique: true, index: true })
  bookingId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true, ref: 'User', index: true })
  userId!: Types.ObjectId;

  @Prop({ type: Number, required: true, min: 1, max: 5 })
  rating!: number;

  @Prop({ type: String, trim: true })
  comment?: string;

  @Prop({ type: [String], default: [] })
  photos?: string[];

  @Prop({ type: String, trim: true })
  reply?: string;

  @Prop({ type: String, enum: ['PUBLISHED', 'HIDDEN'], default: 'PUBLISHED', index: true })
  status!: 'PUBLISHED' | 'HIDDEN';

  @Prop({ type: String, trim: true })
  flagReason?: string;

  @Prop({ type: Types.ObjectId })
  moderatedBy?: Types.ObjectId;

  @Prop({ type: Date })
  moderatedAt?: Date;

  createdAt!: Date;
  updatedAt!: Date;
}

export const ReviewSchema = SchemaFactory.createForClass(Review);

// Indexes
ReviewSchema.index({ tenantId: 1, venueId: 1, rating: -1 });

// Safety guard
ReviewSchema.plugin(tenantGuardPlugin);
