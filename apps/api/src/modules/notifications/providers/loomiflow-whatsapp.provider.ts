import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';
import { WhatsAppRendered } from '../templates/template.types';
import {
  WhatsAppProvider,
  WhatsAppSendResult,
  WhatsAppThrottledException,
  normalizePhoneNumber,
} from './whatsapp.provider';
import { CircuitBreaker } from '../../../common/resilience/circuit-breaker';

@Injectable()
export class LoomiFlowWhatsAppProvider implements WhatsAppProvider {
  private readonly logger = new Logger(LoomiFlowWhatsAppProvider.name);
  readonly circuitBreaker = new CircuitBreaker({
    name: 'loomiflow_whatsapp',
    failureThreshold: 5,
    resetTimeoutMs: 30000,
    callTimeoutMs: 10000,
  });

  constructor(private readonly config: ConfigService) {}

  async sendWhatsApp(
    recipientPhone: string,
    content: WhatsAppRendered,
    dedupeKey: string,
    credentials?: {
      apiKey?: string;
      apiSecret?: string;
      apiUrl?: string;
      preferDirectMessage?: boolean;
    },
  ): Promise<WhatsAppSendResult> {
    const normalized = normalizePhoneNumber(recipientPhone);
    if (!normalized) {
      this.logger.warn(
        `Invalid phone number rejected for LoomiFlow WhatsApp send: ${recipientPhone}`,
      );
      return {
        success: false,
        error: {
          code: 'INVALID_PHONE_NUMBER',
          message: 'Invalid E.164 phone number',
          isPermanent: true,
        },
      };
    }

    // LoomiFlow normalizes to digits without '+' (e.g. 919876543210)
    const to = normalized.replace(/^\+/, '');

    let apiUrl =
      (credentials?.apiUrl && credentials.apiUrl.trim()) ||
      this.config.get<string>('LOOMIFLOW_API_URL') ||
      process.env.LOOMIFLOW_API_URL ||
      'https://whatsappapi.lfvs.in';

    if (apiUrl === 'http://localhost:5000') {
      apiUrl = 'https://whatsappapi.lfvs.in';
    }
    const apiKey =
      credentials?.apiKey ||
      this.config.get<string>('LOOMIFLOW_API_KEY') ||
      process.env.LOOMIFLOW_API_KEY;
    const apiSecret =
      credentials?.apiSecret ||
      this.config.get<string>('LOOMIFLOW_API_SECRET') ||
      process.env.LOOMIFLOW_API_SECRET;

    if (!apiKey || apiKey === 'mock_loomiflow_key') {
      this.logger.warn(
        `LoomiFlow API key missing or mock. Simulating live WhatsApp dispatch for ${to}`,
      );
      return {
        success: true,
        messageId: `loomiflow_mock_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      };
    }

    const preferDirect =
      credentials?.preferDirectMessage ||
      this.config.get<string>('LOOMIFLOW_DIRECT_MESSAGE') === 'true' ||
      process.env.LOOMIFLOW_DIRECT_MESSAGE === 'true';

    return this.circuitBreaker.execute(async () => {
      // 0. If direct messaging is configured, send high-priority plain-text pass immediately
      if (preferDirect && content.textFallback) {
        const messagePath = '/api/v1/external/send-message';
        const messagePayload = {
          to,
          message: content.textFallback,
          correlationId: dedupeKey,
        };

        try {
          const directResult = await this.executePostRequest(
            apiUrl,
            messagePath,
            messagePayload,
            apiKey,
            apiSecret,
          );
          if (directResult.success) {
            return {
              success: true,
              messageId: directResult.messageId || `lf_txt_${Date.now()}`,
            };
          }
        } catch (directErr: any) {
          if (directErr instanceof WhatsAppThrottledException) {
            throw directErr;
          }
          this.logger.warn(
            `LoomiFlow direct message failed for ${to} (${directErr.message}). Attempting template...`,
          );
        }
      }

      // 1. First attempt: Send Template Message
      const templatePath = '/api/v1/external/send-template';
      const templatePayload = {
        to,
        templateName: content.templateName,
        languageCode: content.languageCode?.startsWith('hi') ? 'hi' : 'en',
        components: content.components || [],
        correlationId: dedupeKey,
        templateContent: content.textFallback,
      };

      try {
        const result = await this.executePostRequest(
          apiUrl,
          templatePath,
          templatePayload,
          apiKey,
          apiSecret,
        );
        if (result.success) {
          return {
            success: true,
            messageId: result.messageId || `lf_${Date.now()}`,
          };
        }
      } catch (templateError: any) {
        if (templateError instanceof WhatsAppThrottledException) {
          throw templateError;
        }

        this.logger.warn(
          `LoomiFlow send-template failed for ${to} (${templateError.message}). Attempting plain-text fallback...`,
        );

        // 2. Fallback attempt: Send plain-text WhatsApp message
        if (content.textFallback) {
          const messagePath = '/api/v1/external/send-message';
          const messagePayload = {
            to,
            message: content.textFallback,
            correlationId: dedupeKey,
          };

          try {
            const fallbackResult = await this.executePostRequest(
              apiUrl,
              messagePath,
              messagePayload,
              apiKey,
              apiSecret,
            );
            if (fallbackResult.success) {
              return {
                success: true,
                messageId: fallbackResult.messageId || `lf_txt_${Date.now()}`,
              };
            }
          } catch (fallbackError: any) {
            if (fallbackError instanceof WhatsAppThrottledException) {
              throw fallbackError;
            }
            this.logger.error(
              `LoomiFlow plain-text fallback also failed for ${to}: ${fallbackError.message}`,
            );
          }
        }

        return {
          success: false,
          error: {
            code: templateError.code || 'LOOMIFLOW_SEND_ERROR',
            message: templateError.message || 'LoomiFlow WhatsApp delivery failed',
            isPermanent: templateError.isPermanent ?? false,
          },
        };
      }

      return {
        success: false,
        error: {
          code: 'UNKNOWN_FAILURE',
          message: 'Unable to deliver message through LoomiFlow gateway',
          isPermanent: false,
        },
      };
    });
  }

  private async executePostRequest(
    baseUrl: string,
    path: string,
    body: Record<string, any>,
    apiKey: string,
    apiSecret?: string,
  ): Promise<{ success: boolean; messageId?: string; data?: any }> {
    const url = `${baseUrl.replace(/\/+$/, '')}${path}`;
    const timestamp = new Date().toISOString();
    const bodyStr = JSON.stringify(body);

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'x-timestamp': timestamp,
    };

    if (apiSecret) {
      const stringToSign = `${timestamp}POST${path}${bodyStr}`;
      const signature = crypto.createHmac('sha256', apiSecret).update(stringToSign).digest('hex');
      headers['x-signature'] = signature;
    }

    const response = await fetch(url, {
      method: 'POST',
      headers,
      body: bodyStr,
      signal: AbortSignal.timeout(10000),
    });

    const respData: any = await response.json().catch(() => ({}));

    if (!response.ok) {
      const status = response.status;
      const errorMsg = respData?.error || respData?.message || response.statusText;

      if (status === 429) {
        throw new WhatsAppThrottledException(`LoomiFlow rate limit exceeded: ${errorMsg}`);
      }

      const isPermanent = status === 400 || status === 404;
      const err: any = new Error(errorMsg);
      err.code = respData?.code || status;
      err.isPermanent = isPermanent;
      throw err;
    }

    return {
      success: true,
      messageId: respData?.messageId || respData?.logId || respData?.data?.id,
      data: respData,
    };
  }
}
