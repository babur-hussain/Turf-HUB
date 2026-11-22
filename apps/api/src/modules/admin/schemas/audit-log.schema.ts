import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

export type AuditLogDocument = AuditLog & Document;

@Schema({ timestamps: true, collection: 'audit_logs' })
export class AuditLog {
  @Prop({ type: Types.ObjectId, required: true, ref: 'User', index: true })
  actorId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Tenant', index: true })
  tenantId?: Types.ObjectId;

  @Prop({ type: String, required: true, index: true })
  action!: string; // e.g. "TENANT_VERIFIED", "PRICE_UPDATED", "SLOT_OVERRIDE"

  @Prop({ type: String, required: true, index: true })
  entity!: string; // e.g. "Venue", "Tenant", "PricingRule"

  @Prop({ type: String, required: true, index: true })
  entityId!: string;

  @Prop({ type: Object })
  before?: Record<string, any>;

  @Prop({ type: Object })
  after?: Record<string, any>;

  @Prop({ type: String })
  ip?: string;

  @Prop({ type: String })
  userAgent?: string;

  createdAt!: Date;
  updatedAt!: Date;
}

export const AuditLogSchema = SchemaFactory.createForClass(AuditLog);

// Indexes
AuditLogSchema.index({ tenantId: 1, createdAt: -1 });
AuditLogSchema.index({ entity: 1, entityId: 1 });
AuditLogSchema.index({ actorId: 1, createdAt: -1 });
