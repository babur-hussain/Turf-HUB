import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document } from 'mongoose';
import { WhatsAppTemplateStatus } from '@turfhub/shared';

export type WhatsAppTemplateDocument = WhatsAppTemplate & Document;

@Schema({ timestamps: true, collection: 'whatsapp_templates' })
export class WhatsAppTemplate {
  @Prop({ type: String, required: true })
  name!: string;

  @Prop({ type: String, required: true })
  language!: string;

  @Prop({ type: String, default: 'UTILITY' })
  category!: string;

  @Prop({
    type: String,
    enum: WhatsAppTemplateStatus,
    default: WhatsAppTemplateStatus.PENDING,
    index: true,
  })
  status!: WhatsAppTemplateStatus;

  @Prop({ type: String, sparse: true })
  metaTemplateId?: string;

  @Prop({ type: String })
  rejectionReason?: string;

  @Prop({ type: [Object], default: [] })
  components!: Record<string, any>[];

  @Prop({ type: Date, default: Date.now })
  syncedAt!: Date;

  createdAt!: Date;
  updatedAt!: Date;
}

export const WhatsAppTemplateSchema = SchemaFactory.createForClass(WhatsAppTemplate);
WhatsAppTemplateSchema.index({ name: 1, language: 1 }, { unique: true });
