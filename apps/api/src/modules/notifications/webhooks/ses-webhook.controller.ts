import {
  Controller,
  Post,
  Body,
  HttpCode,
  HttpStatus,
  Logger,
  ForbiddenException,
  BadRequestException,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Throttle } from '@nestjs/throttler';
import { Model } from 'mongoose';
import { InjectModel } from '@nestjs/mongoose';
import * as crypto from 'crypto';
import { Public } from '../../../common/decorators/public.decorator';
import { EmailSuppression, EmailSuppressionDocument } from '../schemas/email-suppression.schema';
import { EmailSuppressionReason } from '@turfhub/shared';

const ALLOWED_SNS_CERT_HOST = /^sns\.[a-z0-9-]+\.amazonaws\.com$/;
const ALLOWED_SNS_CERT_PATH = /^\/SimpleNotificationService-[a-zA-Z0-9-]+\.pem$/;

@Throttle({ default: { limit: 300, ttl: 60000 }, burst: { limit: 60, ttl: 10000 } })
@Controller('webhooks/ses')
export class SesWebhookController {
  private readonly logger = new Logger(SesWebhookController.name);
  private readonly certCache = new Map<string, string>();

  constructor(
    @InjectModel(EmailSuppression.name)
    private readonly suppressionModel: Model<EmailSuppressionDocument>,
    @Optional() private readonly config?: ConfigService,
  ) {}

  @Public()
  @Post()
  @HttpCode(HttpStatus.OK)
  async handleSesWebhook(@Body() payload: any) {
    if (!payload || typeof payload !== 'object') {
      throw new BadRequestException('Invalid SNS payload');
    }

    // 1. Always verify AWS SNS cryptographic signature & cert origin first
    const verified = await this.verifySnsSignature(payload);
    if (!verified) {
      this.logger.warn('Rejected AWS SES/SNS webhook with invalid signature or cert URL.');
      throw new ForbiddenException({
        code: 'INVALID_SNS_SIGNATURE',
        message: 'AWS SNS signature verification failed',
      });
    }

    // TopicArn allowlist check (mandatory in production)
    const allowedTopicArn = this.config?.get<string>('SES_SNS_TOPIC_ARN');
    const isProd =
      this.config?.get<string>('NODE_ENV') === 'production' ||
      process.env.NODE_ENV === 'production';
    if (isProd && !allowedTopicArn) {
      throw new ForbiddenException({
        code: 'SES_SNS_TOPIC_NOT_CONFIGURED',
        message: 'SES_SNS_TOPIC_ARN must be configured in production',
      });
    }
    if (allowedTopicArn && payload.TopicArn !== allowedTopicArn) {
      throw new ForbiddenException({
        code: 'INVALID_SNS_TOPIC',
        message: 'Unexpected SNS TopicArn',
      });
    }

    // 2. Handle SNS Subscription Confirmation ONLY against verified AWS SNS endpoints (prevents SSRF)
    if (payload.Type === 'SubscriptionConfirmation' && payload.SubscribeURL) {
      const safeSubscribeUrl = this.validateAwsSnsUrl(payload.SubscribeURL, false);
      this.logger.log(`Verified SNS subscription confirmation from ${safeSubscribeUrl.hostname}`);
      try {
        await fetch(safeSubscribeUrl.toString(), { method: 'GET' });
        this.logger.log('SNS subscription confirmed successfully.');
      } catch (err: any) {
        this.logger.error(`Failed to confirm SNS subscription: ${err.message}`);
      }
      return 'SUBSCRIPTION_CONFIRMED';
    }

    // 3. Handle verified SES Notification (Bounce / Complaint)
    if (payload.Type === 'Notification' && payload.Message) {
      let message: any;
      try {
        message =
          typeof payload.Message === 'string' ? JSON.parse(payload.Message) : payload.Message;
      } catch {
        this.logger.warn('Failed to parse SNS Message JSON string.');
        return 'OK';
      }

      const notificationType = message.notificationType;

      if (notificationType === 'Bounce') {
        const bouncedRecipients = message.bounce?.bouncedRecipients || [];
        for (const r of bouncedRecipients) {
          const email = r.emailAddress?.toLowerCase().trim();
          if (email) {
            await this.suppressionModel.updateOne(
              { email },
              {
                $set: {
                  reason: EmailSuppressionReason.BOUNCE,
                  source: 'SES_SNS',
                  details: message.bounce,
                },
              },
              { upsert: true },
            );
            this.logger.warn(`Added ${email} to email suppressions (BOUNCE)`);
          }
        }
      } else if (notificationType === 'Complaint') {
        const complainedRecipients = message.complaint?.complainedRecipients || [];
        for (const r of complainedRecipients) {
          const email = r.emailAddress?.toLowerCase().trim();
          if (email) {
            await this.suppressionModel.updateOne(
              { email },
              {
                $set: {
                  reason: EmailSuppressionReason.COMPLAINT,
                  source: 'SES_SNS',
                  details: message.complaint,
                },
              },
              { upsert: true },
            );
            this.logger.warn(`Added ${email} to email suppressions (COMPLAINT)`);
          }
        }
      }
    }

    return 'OK';
  }

  private validateAwsSnsUrl(rawUrl: unknown, requirePemPath: boolean): URL {
    if (typeof rawUrl !== 'string') {
      throw new ForbiddenException('Invalid AWS SNS URL');
    }
    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      throw new ForbiddenException('Malformed AWS SNS URL');
    }

    if (
      parsed.protocol !== 'https:' ||
      parsed.port !== '' ||
      parsed.username ||
      parsed.password ||
      !ALLOWED_SNS_CERT_HOST.test(parsed.hostname)
    ) {
      throw new ForbiddenException('Untrusted AWS SNS endpoint domain');
    }

    if (requirePemPath && !ALLOWED_SNS_CERT_PATH.test(parsed.pathname)) {
      throw new ForbiddenException('Invalid AWS SNS signing certificate path');
    }

    return parsed;
  }

  private buildSnsCanonicalString(payload: Record<string, any>): string | null {
    const type = payload.Type;
    const fields =
      type === 'Notification'
        ? payload.Subject !== undefined
          ? ['Message', 'MessageId', 'Subject', 'Timestamp', 'TopicArn', 'Type']
          : ['Message', 'MessageId', 'Timestamp', 'TopicArn', 'Type']
        : type === 'SubscriptionConfirmation' || type === 'UnsubscribeConfirmation'
          ? ['Message', 'MessageId', 'SubscribeURL', 'Timestamp', 'Token', 'TopicArn', 'Type']
          : null;

    if (!fields) return null;

    let canonical = '';
    for (const key of fields) {
      if (payload[key] === undefined) {
        return null;
      }
      canonical += `${key}\n${payload[key]}\n`;
    }
    return canonical;
  }

  private async verifySnsSignature(payload: Record<string, any>): Promise<boolean> {
    if (!payload.Signature || !payload.SigningCertURL || !payload.Type) {
      return false;
    }

    const certUrl = this.validateAwsSnsUrl(payload.SigningCertURL, true).toString();
    const canonical = this.buildSnsCanonicalString(payload);
    if (!canonical) {
      return false;
    }

    let pem = this.certCache.get(certUrl);
    if (!pem) {
      const resp = await fetch(certUrl, { method: 'GET' });
      if (!resp.ok) {
        return false;
      }
      pem = await resp.text();
      if (!pem.includes('BEGIN CERTIFICATE')) {
        return false;
      }
      this.certCache.set(certUrl, pem);
    }

    const algo = payload.SignatureVersion === '2' ? 'RSA-SHA256' : 'RSA-SHA1';
    try {
      const verifier = crypto.createVerify(algo);
      verifier.update(canonical, 'utf8');
      return verifier.verify(pem, payload.Signature, 'base64');
    } catch {
      return false;
    }
  }
}
