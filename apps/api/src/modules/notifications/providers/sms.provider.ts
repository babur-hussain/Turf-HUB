import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SmsRendered } from '../templates/template.types';
import { DevOutboxService } from './dev-outbox.service';
import { normalizePhoneNumber } from './whatsapp.provider';
import { NotificationChannel } from '@turfhub/shared';

export interface SmsSendResult {
  success: boolean;
  messageId?: string;
  error?: {
    code: string;
    message: string;
  };
}

export interface SmsProvider {
  sendSms(recipientPhone: string, content: SmsRendered, dedupeKey: string): Promise<SmsSendResult>;
}

@Injectable()
export class Msg91SmsProvider implements SmsProvider {
  private readonly logger = new Logger(Msg91SmsProvider.name);

  constructor(private readonly config: ConfigService) {}

  async sendSms(
    recipientPhone: string,
    content: SmsRendered,
    _dedupeKey: string,
  ): Promise<SmsSendResult> {
    const enabled = this.config.get<boolean>('SMS_ENABLED');
    if (!enabled) {
      this.logger.debug(
        `SMS sending is disabled (SMS_ENABLED=false). Skipping send to ${recipientPhone}.`,
      );
      return { success: true, messageId: `sms_disabled_${Date.now()}` };
    }

    const normalized = normalizePhoneNumber(recipientPhone);
    if (!normalized) {
      return { success: false, error: { code: 'INVALID_PHONE', message: 'Invalid phone format' } };
    }

    const authKey = this.config.get<string>('MSG91_AUTH_KEY');
    const senderId = this.config.get<string>('SMS_SENDER_ID') || 'TRFHUB';

    if (!authKey) {
      const isProd =
        this.config.get<string>('NODE_ENV') === 'production' ||
        process.env.NODE_ENV === 'production';
      if (isProd) {
        return {
          success: false,
          error: { code: 'SMS_NOT_CONFIGURED', message: 'MSG91_AUTH_KEY is missing in production.' },
        };
      }
      this.logger.warn(`MSG91_AUTH_KEY not set. Simulating SMS dispatch to ${normalized}`);
      return { success: true, messageId: `msg91_mock_${Date.now()}` };
    }

    const url = 'https://control.msg91.com/api/v5/flow/';
    const mobileWithoutPlus = normalized.replace(/^\+/, '');

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          authkey: authKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          template_id: content.dltTemplateId,
          sender: senderId,
          short_url: '0',
          recipients: [
            {
              mobiles: mobileWithoutPlus,
              text: content.text,
            },
          ],
        }),
        signal: AbortSignal.timeout(10000),
      });

      const body: any = await response.json();
      if (!response.ok || body.type === 'error') {
        const msg = body.message || response.statusText;
        this.logger.error(`MSG91 SMS send failed: ${msg}`);
        return { success: false, error: { code: 'MSG91_ERROR', message: msg } };
      }

      return { success: true, messageId: body.message || `msg91_${Date.now()}` };
    } catch (err: any) {
      this.logger.error(`Network error sending SMS: ${err.message}`, err.stack);
      return { success: false, error: { code: 'NETWORK_ERROR', message: err.message } };
    }
  }
}

@Injectable()
export class MockSmsProvider implements SmsProvider {
  constructor(private readonly outbox: DevOutboxService) {}

  async sendSms(
    recipientPhone: string,
    content: SmsRendered,
    dedupeKey: string,
  ): Promise<SmsSendResult> {
    const normalized = normalizePhoneNumber(recipientPhone) || recipientPhone;

    await this.outbox.record({
      channel: NotificationChannel.SMS,
      recipient: normalized,
      templateKey: content.dltTemplateId,
      body: content.text,
      dedupeKey,
    });

    return {
      success: true,
      messageId: `mock_sms_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
    };
  }
}
