import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EmailProvider, SesEmailProvider, MockEmailProvider } from '../providers/email.provider';
import { renderTemplate } from '../templates/template-registry';
import { NotificationChannel } from '@turfhub/shared';

interface AlertState {
  firstSeenAt: number;
  lastSentAt: number;
  suppressedCount: number;
  title: string;
  details: string;
}

@Injectable()
export class AlertService {
  private readonly logger = new Logger(AlertService.name);
  private readonly alertWindowMs = 30 * 60 * 1000; // 30-minute deduplication window
  private readonly alertCache = new Map<string, AlertState>();
  private emailProvider: EmailProvider;

  constructor(
    private readonly config: ConfigService,
    private readonly sesEmailProvider: SesEmailProvider,
    private readonly mockEmailProvider: MockEmailProvider,
  ) {
    const mode =
      this.config.get<string>('NOTIFICATIONS_MODE_EMAIL') ||
      this.config.get<string>('NOTIFICATIONS_MODE') ||
      'mock';
    this.emailProvider = mode === 'live' ? this.sesEmailProvider : this.mockEmailProvider;
  }

  setEmailProvider(provider: EmailProvider) {
    this.emailProvider = provider;
  }

  /**
   * Dispatches an admin alert with 30-minute deduplication.
   */
  async triggerAdminAlert(
    alertKey: string,
    title: string,
    details: string,
  ): Promise<{ sent: boolean; suppressedCount: number }> {
    const now = Date.now();
    const existing = this.alertCache.get(alertKey);

    if (existing && now - existing.lastSentAt < this.alertWindowMs) {
      existing.suppressedCount += 1;
      existing.title = title;
      existing.details = details;
      this.logger.warn(
        `[AdminAlert] Suppressed duplicate alert "${alertKey}". Suppressed count: ${existing.suppressedCount}`,
      );
      return { sent: false, suppressedCount: existing.suppressedCount };
    }

    const countToSend = existing ? existing.suppressedCount + 1 : 1;
    this.alertCache.set(alertKey, {
      firstSeenAt: existing ? existing.firstSeenAt : now,
      lastSentAt: now,
      suppressedCount: 0,
      title,
      details,
    });

    this.logger.warn(`[AdminAlert] DISPATCHING ALERT [${alertKey}]: ${title}`);

    // 1. Render admin_alert email
    const rendered = renderTemplate('admin_alert', NotificationChannel.EMAIL, 'en', {
      alertKey,
      title,
      details,
      count: countToSend,
    });

    // 2. Dispatch via Email to ADMIN_ALERT_EMAILS
    const adminEmailsRaw = this.config.get<string>('ADMIN_ALERT_EMAILS') || 'admin@turfhub.in';
    const emailList = adminEmailsRaw
      .split(',')
      .map(e => e.trim())
      .filter(Boolean);

    for (const email of emailList) {
      if (rendered.email) {
        await this.emailProvider
          .sendEmail(email, rendered.email, `admin_alert_${alertKey}_${now}`)
          .catch(err => {
            this.logger.error(`Failed to send admin alert email to ${email}: ${err.message}`);
          });
      }
    }

    // 3. Dispatch to Slack Webhook if configured
    const slackWebhookUrl = this.config.get<string>('ADMIN_ALERT_SLACK_WEBHOOK');
    if (slackWebhookUrl) {
      try {
        await fetch(slackWebhookUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text: `🚨 *[TurfHub Alert]* ${title} (x${countToSend})\n*Key:* \`${alertKey}\`\n\`\`\`${details}\`\`\``,
          }),
        });
      } catch (err: any) {
        this.logger.error(`Failed to post to Slack alert webhook: ${err.message}`);
      }
    }

    return { sent: true, suppressedCount: countToSend - 1 };
  }

  clearCache() {
    this.alertCache.clear();
  }
}
