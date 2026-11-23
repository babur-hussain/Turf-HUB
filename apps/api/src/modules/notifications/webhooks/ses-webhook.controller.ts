import { Controller, Post, Body, HttpCode, HttpStatus, Logger } from '@nestjs/common';
import { Model } from 'mongoose';
import { InjectModel } from '@nestjs/mongoose';
import { Public } from '../../../common/decorators/public.decorator';
import { EmailSuppression, EmailSuppressionDocument } from '../schemas/email-suppression.schema';
import { EmailSuppressionReason } from '@turfhub/shared';

@Controller('webhooks/ses')
export class SesWebhookController {
  private readonly logger = new Logger(SesWebhookController.name);

  constructor(
    @InjectModel(EmailSuppression.name)
    private readonly suppressionModel: Model<EmailSuppressionDocument>,
  ) {}

  @Public()
  @Post()
  @HttpCode(HttpStatus.OK)
  async handleSesWebhook(@Body() payload: any) {
    // 1. Handle SNS Subscription Confirmation
    if (payload.Type === 'SubscriptionConfirmation' && payload.SubscribeURL) {
      this.logger.log(
        `SNS Subscription confirmation received. SubscribeURL: ${payload.SubscribeURL}`,
      );
      try {
        await fetch(payload.SubscribeURL);
        this.logger.log('SNS subscription confirmed successfully.');
      } catch (err: any) {
        this.logger.error(`Failed to confirm SNS subscription: ${err.message}`);
      }
      return 'SUBSCRIPTION_CONFIRMED';
    }

    // 2. Handle SES Notification (Bounce / Complaint)
    if (payload.Type === 'Notification' && payload.Message) {
      let message: any;
      try {
        message =
          typeof payload.Message === 'string' ? JSON.parse(payload.Message) : payload.Message;
      } catch (err) {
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
}
