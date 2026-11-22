import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';
import { ReconciliationRunType, ReconciliationStatus } from '@turfhub/shared';

export type ReconciliationRunDocument = ReconciliationRun & Document;

@Schema({ _id: false })
export class ReconciliationDiscrepancy {
  @Prop({ type: String, required: true })
  type!: string; // 'MISSING_LOCAL' | 'MISSING_REMOTE' | 'AMOUNT_MISMATCH' | 'STATUS_MISMATCH' | 'FEE_VARIANCE'

  @Prop({ type: String, required: true })
  referenceId!: string;

  @Prop({ type: Object })
  localValue?: any;

  @Prop({ type: Object })
  remoteValue?: any;

  @Prop({ type: Number })
  variancePaise?: number;

  @Prop({ type: String })
  details?: string;
}

export const ReconciliationDiscrepancySchema =
  SchemaFactory.createForClass(ReconciliationDiscrepancy);

@Schema({ timestamps: true, collection: 'reconciliation_runs' })
export class ReconciliationRun {
  @Prop({ type: String, enum: ReconciliationRunType, required: true, index: true })
  runType!: ReconciliationRunType;

  @Prop({ type: Date, required: true })
  startedAt!: Date;

  @Prop({ type: Date, required: true })
  completedAt!: Date;

  @Prop({ type: String, enum: ReconciliationStatus, required: true, index: true })
  status!: ReconciliationStatus;

  @Prop({ type: Number, default: 0 })
  totalChecked!: number;

  @Prop({ type: Number, default: 0 })
  matchedCount!: number;

  @Prop({ type: [ReconciliationDiscrepancySchema], default: [] })
  discrepancies!: ReconciliationDiscrepancy[];

  @Prop({ type: Object })
  summary?: Record<string, any>;
}

export const ReconciliationRunSchema = SchemaFactory.createForClass(ReconciliationRun);
