import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Model } from 'mongoose';
import { InjectModel } from '@nestjs/mongoose';
import { SESClient, SendEmailCommand } from '@aws-sdk/client-ses';
import { EmailRendered } from '../templates/template.types';
import { EmailSuppression, EmailSuppressionDocument } from '../schemas/email-suppression.schema';
import { DevOutboxService } from './dev-outbox.service';
import { NotificationChannel } from '@turfhub/shared';
import { CircuitBreaker } from '../../../common/resilience/circuit-breaker';

export interface EmailSendResult {
  success: boolean;
  messageId?: string;
  suppressed?: boolean;
  error?: {
    code: string;
    message: string;
  };
}

export interface EmailProvider {
  sendEmail(
    recipientEmail: string,
    content: EmailRendered,
    dedupeKey: string,
  ): Promise<EmailSendResult>;
}

@Injectable()
export class SesEmailProvider implements EmailProvider {
  private readonly logger = new Logger(SesEmailProvider.name);
  private sesClient: SESClient | null = null;
  readonly circuitBreaker = new CircuitBreaker({
    name: 'aws_ses',
    failureThreshold: 5,
    resetTimeoutMs: 30000,
    callTimeoutMs: 10000,
  });

  constructor(
    private readonly config: ConfigService,
    @InjectModel(EmailSuppression.name)
    private readonly suppressionModel: Model<EmailSuppressionDocument>,
  ) {
    const region = this.config.get<string>('SES_REGION') || 'ap-south-1';
    const accessKeyId = this.config.get<string>('AWS_ACCESS_KEY_ID');
    const secretAccessKey = this.config.get<string>('AWS_SECRET_ACCESS_KEY');
    const isProd =
      this.config.get<string>('NODE_ENV') === 'production' ||
      process.env.NODE_ENV === 'production';

    if (accessKeyId && secretAccessKey && accessKeyId !== 'minioadmin') {
      this.sesClient = new SESClient({
        region,
        credentials: {
          accessKeyId,
          secretAccessKey,
        },
      });
    } else if (isProd) {
      // Allow AWS IAM instance profile / ECS task role in production
      this.sesClient = new SESClient({ region });
    }
  }

  async sendEmail(
    recipientEmail: string,
    content: EmailRendered,
    _dedupeKey: string,
  ): Promise<EmailSendResult> {
    const cleanEmail = recipientEmail.toLowerCase().trim();

    // 1. Check suppression list
    const suppressed = await this.suppressionModel.findOne({ email: cleanEmail });
    if (suppressed) {
      this.logger.warn(
        `Email ${cleanEmail} is on suppression list (${suppressed.reason}). Skipping send.`,
      );
      return { success: true, suppressed: true };
    }

    const fromEmail = this.config.get<string>('EMAIL_FROM') || 'notifications@turfhub.in';
    const fromName = this.config.get<string>('EMAIL_FROM_NAME') || 'TurfHub';
    const source = `"${fromName}" <${fromEmail}>`;

    if (!this.sesClient || this.config.get<string>('NOTIFICATIONS_MODE') === 'mock') {
      const isProd =
        this.config.get<string>('NODE_ENV') === 'production' ||
        process.env.NODE_ENV === 'production';
      if (isProd) {
        return {
          success: false,
          error: {
            code: 'SES_NOT_CONFIGURED',
            message: 'Amazon SES client is not configured for production email delivery.',
          },
        };
      }
      this.logger.log(`[SES Simulation] To: ${cleanEmail}, Subject: ${content.subject}`);
      return {
        success: true,
        messageId: `ses_${Date.now()}_mock`,
      };
    }

    return this.circuitBreaker.execute(async () => {
      try {
        const command = new SendEmailCommand({
          Source: source,
          Destination: {
            ToAddresses: [cleanEmail],
          },
          Message: {
            Subject: { Data: content.subject, Charset: 'UTF-8' },
            Body: {
              Html: { Data: content.html, Charset: 'UTF-8' },
              Text: { Data: content.text, Charset: 'UTF-8' },
            },
          },
        });

        const res = await this.sesClient!.send(command);
        return { success: true, messageId: res.MessageId || `ses_${Date.now()}` };
      } catch (err: any) {
        this.logger.error(`SES send failed to ${cleanEmail}: ${err.message}`, err.stack);
        return {
          success: false,
          error: { code: err.name || 'SES_ERROR', message: err.message },
        };
      }
    });
  }
}

@Injectable()
export class MockEmailProvider implements EmailProvider {
  constructor(
    private readonly outbox: DevOutboxService,
    @InjectModel(EmailSuppression.name)
    private readonly suppressionModel: Model<EmailSuppressionDocument>,
  ) {}

  async sendEmail(
    recipientEmail: string,
    content: EmailRendered,
    _dedupeKey: string,
  ): Promise<EmailSendResult> {
    const cleanEmail = recipientEmail.toLowerCase().trim();

    const suppressed = await this.suppressionModel.findOne({ email: cleanEmail });
    if (suppressed) {
      return { success: true, suppressed: true };
    }

    await this.outbox.record({
      channel: NotificationChannel.EMAIL,
      recipient: cleanEmail,
      templateKey: content.subject,
      subject: content.subject,
      body: content.text,
      payload: { html: content.html, listUnsubscribe: content.listUnsubscribe },
      dedupeKey: _dedupeKey,
    });

    return {
      success: true,
      messageId: `mock_email_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    };
  }
}
