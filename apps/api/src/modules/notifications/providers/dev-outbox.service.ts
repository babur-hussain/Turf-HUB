import { Injectable, Logger } from '@nestjs/common';
import { Model } from 'mongoose';
import { InjectModel } from '@nestjs/mongoose';
import { DevOutbox, DevOutboxDocument } from '../schemas/dev-outbox.schema';
import { NotificationChannel } from '@turfhub/shared';

@Injectable()
export class DevOutboxService {
  private readonly logger = new Logger(DevOutboxService.name);

  constructor(
    @InjectModel(DevOutbox.name)
    private readonly outboxModel: Model<DevOutboxDocument>,
  ) {}

  async record(params: {
    channel: NotificationChannel;
    recipient: string;
    templateKey: string;
    language?: string;
    subject?: string;
    title?: string;
    body: string;
    payload?: Record<string, any>;
    dedupeKey: string;
  }): Promise<DevOutboxDocument> {
    this.logger.log(
      `[DevOutbox] [${params.channel}] to ${params.recipient} (Template: ${params.templateKey}, Lang: ${params.language || 'en'}): ${params.title || params.subject || params.body.slice(0, 60)}...`,
    );

    const doc = new this.outboxModel({
      channel: params.channel,
      recipient: params.recipient,
      templateKey: params.templateKey,
      language: params.language || 'en',
      subject: params.subject,
      title: params.title,
      body: params.body,
      payload: params.payload || {},
      dedupeKey: params.dedupeKey,
    });
    return doc.save();
  }

  async getRecent(limit = 100, channel?: NotificationChannel) {
    const filter = channel ? { channel } : {};
    return this.outboxModel.find(filter).sort({ createdAt: -1 }).limit(limit).lean();
  }

  async clear() {
    return this.outboxModel.deleteMany({});
  }
}
