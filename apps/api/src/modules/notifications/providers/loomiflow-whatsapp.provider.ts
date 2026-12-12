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

export interface LoomiFlowCredentials {
  apiKey?: string;
  apiSecret?: string;
  apiUrl?: string;
  customTemplates?: any[];
  verifiedTemplate?: any;
}

export interface TemplateApprovalResolution {
  approved: boolean;
  status: string;
  template?: any;
  reason?: string;
  isTransient?: boolean;
}

@Injectable()
export class LoomiFlowWhatsAppProvider implements WhatsAppProvider {
  private readonly logger = new Logger(LoomiFlowWhatsAppProvider.name);
  private readonly templateCache = new Map<string, { fetchedAt: number; templates: any[] }>();
  private readonly CACHE_TTL_MS = 60_000;

  readonly circuitBreaker = new CircuitBreaker({
    name: 'loomiflow_whatsapp',
    failureThreshold: 5,
    resetTimeoutMs: 30000,
    callTimeoutMs: 10000,
  });

  constructor(private readonly config: ConfigService) {}

  private resolveConfig(credentials?: LoomiFlowCredentials) {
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

    return { apiUrl, apiKey, apiSecret };
  }

  /**
   * Fetch templates from LoomiFlow / Meta Cloud API with a short TTL cache.
   */
  async getLiveTemplates(
    credentials?: LoomiFlowCredentials,
    forceRefresh = false,
  ): Promise<any[] | null> {
    const { apiUrl, apiKey, apiSecret } = this.resolveConfig(credentials);
    if (!apiKey || apiKey === 'mock_loomiflow_key') {
      return null;
    }

    const cacheKey = `${apiUrl}::${apiKey}`;
    if (!forceRefresh) {
      const cached = this.templateCache.get(cacheKey);
      if (cached && Date.now() - cached.fetchedAt < this.CACHE_TTL_MS) {
        return cached.templates;
      }
    }

    const path = '/api/v1/external/templates';
    const url = `${apiUrl.replace(/\/+$/, '')}${path}`;
    const timestamp = new Date().toISOString();

    const headers: Record<string, string> = {
      'x-api-key': apiKey,
      'x-timestamp': timestamp,
    };

    if (apiSecret) {
      const stringToSign = `${timestamp}GET${path}`;
      const signature = crypto.createHmac('sha256', apiSecret).update(stringToSign).digest('hex');
      headers['x-signature'] = signature;
    }

    try {
      const response = await fetch(url, {
        method: 'GET',
        headers,
        signal: AbortSignal.timeout(6000),
      });

      if (!response.ok) {
        this.logger.warn(`Failed to fetch LoomiFlow live templates: HTTP ${response.status}`);
        return null;
      }

      const data: any = await response.json().catch(() => null);
      const templates = data?.data || data?.templates;
      if (!Array.isArray(templates)) {
        return null;
      }

      this.templateCache.set(cacheKey, { fetchedAt: Date.now(), templates });
      return templates;
    } catch (err: any) {
      this.logger.warn(`Could not reach LoomiFlow templates endpoint: ${err?.message}`);
      return null;
    }
  }

  private findMatchingTemplate(templates: any[], templateName: string, languageCode?: string): any {
    const matches = templates.filter(t => t?.name === templateName);
    if (matches.length === 0) return null;
    if (matches.length === 1) return matches[0];

    const lang = (languageCode || 'en').toLowerCase();
    const langPrefix = lang.split(/[_-]/)[0] || 'en';

    return (
      matches.find(t => String(t.language || '').toLowerCase() === lang) ||
      matches.find(t => String(t.language || '').toLowerCase().startsWith(langPrefix)) ||
      matches.find(t => String(t.status || '').toUpperCase() === 'APPROVED') ||
      matches[0]
    );
  }

  /**
   * Verify that the target template exists and is APPROVED on Meta / LoomiFlow.
   * Only APPROVED templates may be dispatched via WhatsApp.
   */
  async resolveApprovedTemplate(
    templateName: string,
    languageCode: string,
    credentials?: LoomiFlowCredentials,
  ): Promise<TemplateApprovalResolution> {
    if (!templateName || !/^[a-z0-9_]+$/.test(templateName)) {
      return {
        approved: false,
        status: 'INVALID_TEMPLATE_NAME',
        reason: `Invalid template name "${templateName}". Must be lowercase alphanumeric with underscores.`,
      };
    }

    if (credentials?.verifiedTemplate) {
      const status = String(credentials.verifiedTemplate.status || '').toUpperCase();
      if (status === 'APPROVED') {
        return { approved: true, status: 'APPROVED', template: credentials.verifiedTemplate };
      }
      return {
        approved: false,
        status,
        template: credentials.verifiedTemplate,
        reason: `Template "${templateName}" status is ${status}; only APPROVED templates are allowed.`,
      };
    }

    const liveTemplates = await this.getLiveTemplates(credentials);
    if (liveTemplates) {
      const match = this.findMatchingTemplate(liveTemplates, templateName, languageCode);
      if (!match) {
        return {
          approved: false,
          status: 'NOT_FOUND',
          reason: `Template "${templateName}" was not found in Meta/LoomiFlow templates.`,
        };
      }

      const status = String(match.status || '').toUpperCase();
      if (status !== 'APPROVED') {
        return {
          approved: false,
          status,
          template: match,
          reason: `Template "${templateName}" is ${status} in Meta; only APPROVED templates can be sent.`,
        };
      }

      return { approved: true, status: 'APPROVED', template: match };
    }

    // Fallback to synced customTemplates saved on the venue if live fetch was unavailable
    if (credentials?.customTemplates && credentials.customTemplates.length > 0) {
      const localMatch = this.findMatchingTemplate(
        credentials.customTemplates,
        templateName,
        languageCode,
      );
      if (!localMatch) {
        return {
          approved: false,
          status: 'NOT_FOUND',
          reason: `Template "${templateName}" is not configured or synced for this venue.`,
        };
      }

      const localStatus = String(localMatch.status || '').toUpperCase();
      if (localStatus !== 'APPROVED') {
        return {
          approved: false,
          status: localStatus,
          template: localMatch,
          reason: `Template "${templateName}" has status ${localStatus}; only APPROVED templates can be sent.`,
        };
      }

      return { approved: true, status: 'APPROVED', template: localMatch };
    }

    return {
      approved: false,
      status: 'UNVERIFIED',
      reason: `Unable to verify APPROVED status for WhatsApp template "${templateName}".`,
      isTransient: true,
    };
  }

  /**
   * Align languageCode, components parameter counts, and rendered preview text
   * to the approved Meta template definition.
   */
  private buildAlignedTemplatePayload(
    to: string,
    content: WhatsAppRendered,
    dedupeKey: string,
    approvedTemplate?: any,
  ) {
    const resolvedLanguage =
      approvedTemplate?.language || (content.languageCode?.startsWith('hi') ? 'hi' : 'en');

    const rawComponents = Array.isArray(content.components) ? content.components : [];
    const inputBodyComp = rawComponents.find(c => String(c?.type).toLowerCase() === 'body');
    const inputBodyParams: any[] = Array.isArray(inputBodyComp?.parameters)
      ? inputBodyComp.parameters
      : [];

    const inputButtonComp = rawComponents.find(c => String(c?.type).toLowerCase() === 'button');

    let alignedComponents: any[] = rawComponents;
    let renderedTemplateText = content.textFallback;

    if (approvedTemplate && Array.isArray(approvedTemplate.components)) {
      alignedComponents = [];

      const tplBody = approvedTemplate.components.find(
        (c: any) => String(c?.type).toUpperCase() === 'BODY',
      );
      const bodyText: string = tplBody?.text || '';
      const placeholderMatches = [...bodyText.matchAll(/\{\{(\d+)\}\}/g)];
      const expectedBodyCount = placeholderMatches.reduce(
        (max, m) => Math.max(max, Number(m[1] || 0)),
        0,
      );

      if (expectedBodyCount > 0) {
        const finalParams: Array<{ type: 'text'; text: string }> = [];
        for (let i = 0; i < expectedBodyCount; i++) {
          const val = inputBodyParams[i]?.text ?? '-';
          finalParams.push({ type: 'text', text: String(val) });
        }
        alignedComponents.push({
          type: 'body',
          parameters: finalParams,
        });

        // Build exact rendered preview text from the approved template body
        let interpolated = bodyText;
        for (let i = 1; i <= expectedBodyCount; i++) {
          interpolated = interpolated.replace(
            new RegExp(`\\{\\{${i}\\}\\}`, 'g'),
            finalParams[i - 1]?.text || '-',
          );
        }
        const tplHeader = approvedTemplate.components.find(
          (c: any) => String(c?.type).toUpperCase() === 'HEADER' && c?.text,
        );
        renderedTemplateText = tplHeader?.text ? `*${tplHeader.text}*\n\n${interpolated}` : interpolated;
      } else if (bodyText) {
        const tplHeader = approvedTemplate.components.find(
          (c: any) => String(c?.type).toUpperCase() === 'HEADER' && c?.text,
        );
        renderedTemplateText = tplHeader?.text ? `*${tplHeader.text}*\n\n${bodyText}` : bodyText;
      }

      const tplButtons = approvedTemplate.components.find(
        (c: any) => String(c?.type).toUpperCase() === 'BUTTONS',
      );
      const buttonsList: any[] = Array.isArray(tplButtons?.buttons) ? tplButtons.buttons : [];
      buttonsList.forEach((btn, idx) => {
        if (String(btn?.type).toUpperCase() === 'URL' && /\{\{1\}\}/.test(String(btn?.url || ''))) {
          const paramText = inputButtonComp?.parameters?.[0]?.text;
          if (paramText) {
            alignedComponents.push({
              type: 'button',
              sub_type: 'url',
              index: String(idx),
              parameters: [{ type: 'text', text: String(paramText) }],
            });
          }
        }
      });
    }

    return {
      to,
      templateName: content.templateName,
      languageCode: resolvedLanguage,
      components: alignedComponents,
      correlationId: dedupeKey,
      templateContent: renderedTemplateText,
    };
  }

  async sendWhatsApp(
    recipientPhone: string,
    content: WhatsAppRendered,
    dedupeKey: string,
    credentials?: LoomiFlowCredentials,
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

    if (!content.templateName) {
      return {
        success: false,
        error: {
          code: 'TEMPLATE_REQUIRED',
          message: 'Approved WhatsApp template name is required. Direct text messages are disabled.',
          isPermanent: true,
        },
      };
    }

    // LoomiFlow normalizes to digits without '+' (e.g. 919876543210)
    const to = normalized.replace(/^\+/, '');
    const { apiUrl, apiKey, apiSecret } = this.resolveConfig(credentials);

    if (!apiKey || apiKey === 'mock_loomiflow_key') {
      const isProd =
        this.config.get<string>('NODE_ENV') === 'production' ||
        process.env.NODE_ENV === 'production';
      if (isProd) {
        return {
          success: false,
          error: {
            code: 'LOOMIFLOW_NOT_CONFIGURED',
            message: 'LoomiFlow API key is missing or mock in production.',
            isPermanent: false,
          },
        };
      }
      this.logger.warn(
        `LoomiFlow API key missing or mock. Simulating approved template dispatch (${content.templateName}) for ${to}`,
      );
      return {
        success: true,
        messageId: `loomiflow_mock_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      };
    }

    // Strict check: only APPROVED Meta/admin-configured templates may be sent
    const approval = await this.resolveApprovedTemplate(
      content.templateName,
      content.languageCode,
      credentials,
    );

    if (!approval.approved) {
      this.logger.warn(
        `Blocked unapproved WhatsApp template "${content.templateName}" for ${to}: ${approval.reason}`,
      );
      return {
        success: false,
        error: {
          code: 'TEMPLATE_NOT_APPROVED',
          message: approval.reason || `Template "${content.templateName}" is not approved`,
          isPermanent: !approval.isTransient,
        },
      };
    }

    return this.circuitBreaker.execute(async () => {
      const templatePath = '/api/v1/external/send-template';
      const templatePayload = this.buildAlignedTemplatePayload(
        to,
        content,
        dedupeKey,
        approval.template,
      );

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

        this.logger.error(
          `LoomiFlow send-template failed for ${to} (${content.templateName}): ${templateError.message}`,
        );

        return {
          success: false,
          error: {
            code: templateError.code || 'LOOMIFLOW_TEMPLATE_SEND_ERROR',
            message: templateError.message || 'LoomiFlow WhatsApp template delivery failed',
            isPermanent: templateError.isPermanent ?? false,
          },
        };
      }

      return {
        success: false,
        error: {
          code: 'UNKNOWN_FAILURE',
          message: 'Unable to deliver approved template through LoomiFlow gateway',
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
