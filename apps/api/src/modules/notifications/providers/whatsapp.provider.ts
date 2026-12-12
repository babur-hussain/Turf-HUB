import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { WhatsAppRendered } from '../templates/template.types';
import { DevOutboxService } from './dev-outbox.service';
import { NotificationChannel } from '@turfhub/shared';
import { CircuitBreaker } from '../../../common/resilience/circuit-breaker';

export class WhatsAppThrottledException extends Error {
  constructor(
    message: string,
    public readonly retryAfterSeconds = 60,
  ) {
    super(message);
    this.name = 'WhatsAppThrottledException';
  }
}

export interface WhatsAppSendResult {
  success: boolean;
  messageId?: string;
  error?: {
    code: number | string;
    message: string;
    isPermanent: boolean;
  };
}

export interface WhatsAppProvider {
  sendWhatsApp(
    recipientPhone: string,
    content: WhatsAppRendered,
    dedupeKey: string,
    credentials?: any,
  ): Promise<WhatsAppSendResult>;
}

/**
 * Normalizes an Indian or international phone number to clean E.164.
 * Returns null if invalid.
 */
export function normalizePhoneNumber(rawPhone: string): string | null {
  if (!rawPhone) return null;
  const cleaned = rawPhone.replace(/[\s()-]/g, '');

  // Format +91XXXXXXXXXX
  if (/^\+91[6-9]\d{9}$/.test(cleaned)) {
    return cleaned;
  }
  // Format 91XXXXXXXXXX
  if (/^91[6-9]\d{9}$/.test(cleaned)) {
    return `+${cleaned}`;
  }
  // Format 10 digits starting with 6-9
  if (/^[6-9]\d{9}$/.test(cleaned)) {
    return `+91${cleaned}`;
  }
  // International E.164 general format (+ followed by 7-15 digits)
  if (/^\+[1-9]\d{6,14}$/.test(cleaned)) {
    return cleaned;
  }

  return null;
}

@Injectable()
export class MetaWhatsAppProvider implements WhatsAppProvider {
  private readonly logger = new Logger(MetaWhatsAppProvider.name);
  readonly circuitBreaker = new CircuitBreaker({
    name: 'meta_whatsapp',
    failureThreshold: 5,
    resetTimeoutMs: 30000,
    callTimeoutMs: 10000,
  });

  constructor(private readonly config: ConfigService) {}

  async sendWhatsApp(
    recipientPhone: string,
    content: WhatsAppRendered,
    _dedupeKey: string,
  ): Promise<WhatsAppSendResult> {
    const normalized = normalizePhoneNumber(recipientPhone);
    if (!normalized) {
      this.logger.warn(`Invalid phone number rejected for WhatsApp send: ${recipientPhone}`);
      return {
        success: false,
        error: {
          code: 'INVALID_PHONE_NUMBER',
          message: 'Invalid E.164 phone number',
          isPermanent: true,
        },
      };
    }

    // Meta Graph API expects digits without '+'
    const to = normalized.replace(/^\+/, '');

    const version = this.config.get<string>('WA_API_VERSION') || 'v21.0';
    const phoneId = this.config.get<string>('WA_PHONE_NUMBER_ID');
    const token = this.config.get<string>('WA_ACCESS_TOKEN');

    if (!phoneId || !token || phoneId === 'mock_wa_phone_id' || token === 'mock_wa_access_token') {
      const isProd =
        this.config.get<string>('NODE_ENV') === 'production' ||
        process.env.NODE_ENV === 'production';
      if (isProd) {
        return {
          success: false,
          error: {
            code: 'WHATSAPP_NOT_CONFIGURED',
            message: 'Meta WhatsApp credentials are missing or mock in production.',
            isPermanent: false,
          },
        };
      }
      this.logger.warn(`WhatsApp credentials missing or mock. Simulating live dispatch for ${to}`);
      return {
        success: true,
        messageId: `wamid.HBgL${Date.now()}mock`,
      };
    }

    const url = `https://graph.facebook.com/${version}/${phoneId}/messages`;
    const payload = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to,
      type: 'template',
      template: {
        name: content.templateName,
        language: {
          code: content.languageCode,
        },
        components: content.components,
      },
    };

    return this.circuitBreaker.execute(async () => {
      try {
        const response = await fetch(url, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(10000),
        });

        const body: any = await response.json();

        if (!response.ok) {
          const error = body?.error || {};
          const code = error.code || response.status;
          const msg = error.message || response.statusText;

          // Meta Throttling / Rate Limit errors
          if (code === 130429 || code === 80007 || code === 4) {
            this.logger.warn(`WhatsApp rate limit hit (code ${code}): ${msg}`);
            throw new WhatsAppThrottledException(`Meta rate limit hit: ${msg}`);
          }

          const isPermanent =
            code === 131026 || code === 132000 || code === 132001 || code === 131051;
          this.logger.error(`Meta WhatsApp send failed (code ${code}): ${msg}`);

          return {
            success: false,
            error: { code, message: msg, isPermanent },
          };
        }

        const messageId = body?.messages?.[0]?.id || `wamid.${Date.now()}`;
        return { success: true, messageId };
      } catch (err: any) {
        if (err instanceof WhatsAppThrottledException) {
          throw err;
        }
        this.logger.error(
          `Network or unexpected error sending WhatsApp to ${to}: ${err.message}`,
          err.stack,
        );
        return {
          success: false,
          error: { code: 'NETWORK_ERROR', message: err.message, isPermanent: false },
        };
      }
    });
  }
}

@Injectable()
export class MockWhatsAppProvider implements WhatsAppProvider {
  constructor(private readonly outbox: DevOutboxService) {}

  async sendWhatsApp(
    recipientPhone: string,
    content: WhatsAppRendered,
    dedupeKey: string,
  ): Promise<WhatsAppSendResult> {
    const normalized = normalizePhoneNumber(recipientPhone);
    if (!normalized) {
      return {
        success: false,
        error: { code: 'INVALID_PHONE_NUMBER', message: 'Invalid phone number', isPermanent: true },
      };
    }

    await this.outbox.record({
      channel: NotificationChannel.WHATSAPP,
      recipient: normalized,
      templateKey: content.templateName,
      language: content.languageCode,
      body: content.textFallback,
      payload: {
        components: content.components,
      },
      dedupeKey,
    });

    return {
      success: true,
      messageId: `wamid.HBgL${Date.now()}_mock_${Math.random().toString(36).substring(2, 7)}`,
    };
  }
}
