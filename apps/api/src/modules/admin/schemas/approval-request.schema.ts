import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

export type ApprovalRequestDocument = ApprovalRequest & Document;

export enum ApprovalStatus {
  PENDING = 'PENDING',
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED',
  EXPIRED = 'EXPIRED',
  EXECUTED = 'EXECUTED',
}

export enum ApprovalAction {
  MANUAL_REFUND = 'MANUAL_REFUND',
  FORCE_REFUND = 'FORCE_REFUND',
  EARLY_TRANSFER_RELEASE = 'EARLY_TRANSFER_RELEASE',
  COMMISSION_OVERRIDE = 'COMMISSION_OVERRIDE',
  SUSPEND_TENANT_WITH_BOOKINGS = 'SUSPEND_TENANT_WITH_BOOKINGS',
  CORRECT_MATCH_RESULT = 'CORRECT_MATCH_RESULT',
}

@Schema({ timestamps: true, collection: 'approval_requests' })
export class ApprovalRequest {
  @Prop({ type: String, required: true, enum: Object.values(ApprovalAction), index: true })
  action!: ApprovalAction;

  @Prop({ type: Object, required: true })
  params!: Record<string, any>;

  @Prop({ type: String, required: true, minlength: 10 })
  reason!: string;

  @Prop({ type: Types.ObjectId, required: true, ref: 'User', index: true })
  requestedBy!: Types.ObjectId;

  @Prop({ type: String, default: 'Admin' })
  requestedByName!: string;

  @Prop({
    type: String,
    required: true,
    enum: Object.values(ApprovalStatus),
    default: ApprovalStatus.PENDING,
    index: true,
  })
  status!: ApprovalStatus;

  @Prop({ type: Types.ObjectId, ref: 'User' })
  decidedBy?: Types.ObjectId;

  @Prop({ type: String })
  decidedByName?: string;

  @Prop({ type: Date })
  decidedAt?: Date;

  @Prop({ type: Date, required: true, index: true })
  expiresAt!: Date;

  @Prop({ type: Date })
  executedAt?: Date;

  @Prop({ type: String })
  executionError?: string;

  @Prop({ type: String })
  resultAuditRef?: string;

  createdAt!: Date;
  updatedAt!: Date;
}

export const ApprovalRequestSchema = SchemaFactory.createForClass(ApprovalRequest);

ApprovalRequestSchema.index({ status: 1, expiresAt: 1 });
ApprovalRequestSchema.index({ requestedBy: 1, createdAt: -1 });
ApprovalRequestSchema.index({ createdAt: -1 });
