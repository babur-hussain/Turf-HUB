import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';
import { EmailSuppressionReason } from '@turfhub/shared';

export type EmailSuppressionDocument = EmailSuppression & Document;

@Schema({ timestamps: true, collection: 'email_suppressions' })
export class EmailSuppression {
  @Prop({ type: String, required: true, unique: true, lowercase: true, trim: true, index: true })
  email!: string;

  @Prop({ type: String, enum: EmailSuppressionReason, required: true, index: true })
  reason!: EmailSuppressionReason;

  @Prop({ type: String, default: 'SES' })
  source!: string;

  @Prop({ type: Object })
  details?: Record<string, any>;

  createdAt!: Date;
  updatedAt!: Date;
}

export const EmailSuppressionSchema = SchemaFactory.createForClass(EmailSuppression);
