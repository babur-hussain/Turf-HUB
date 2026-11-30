import { Injectable, Logger } from '@nestjs/common';
import { NotificationCategory, NotificationChannel, NotificationPriority } from '@turfhub/shared';
import { DEFAULT_CHANNEL_MATRIX, RouteRule } from './routing-matrix';
import { NotificationPreferenceDocument } from '../schemas/notification-preference.schema';

export interface ResolvedRouting {
  category: NotificationCategory;
  priority: NotificationPriority;
  channels: NotificationChannel[];
  fallbackAllowed: boolean;
}

@Injectable()
export class NotificationRoutingService {
  private readonly logger = new Logger(NotificationRoutingService.name);

  resolveChannels(params: {
    eventKey: string;
    templateKey: string;
    priorityOverride?: NotificationPriority;
    channelsOverride?: NotificationChannel[];
    preferences?: NotificationPreferenceDocument | null;
    hasWhatsAppConsent: boolean;
    userTimezone?: string;
  }): ResolvedRouting {
    const rule: RouteRule = DEFAULT_CHANNEL_MATRIX[params.eventKey] || {
      category: NotificationCategory.BOOKINGS,
      priority: NotificationPriority.NORMAL,
      defaultChannels: [NotificationChannel.INBOX, NotificationChannel.PUSH],
      fallbackAllowed: false,
    };

    const priority = params.priorityOverride || rule.priority;
    const category = rule.category;
    let candidateChannels = params.channelsOverride || [...rule.defaultChannels];

    // 1. WhatsApp consent check: Must have explicit recorded opt-in,
    // OR explicit channelsOverride (user tapped 'Send WhatsApp Pass'),
    // OR critical transactional booking pass with recipient phone
    const isExplicitWhatsAppRequest = params.channelsOverride?.includes(NotificationChannel.WHATSAPP);
    const isTransactionalBookingPass =
      category === NotificationCategory.BOOKINGS && priority === NotificationPriority.CRITICAL;

    if (candidateChannels.includes(NotificationChannel.WHATSAPP)) {
      if (!params.hasWhatsAppConsent && !isExplicitWhatsAppRequest && !isTransactionalBookingPass) {
        candidateChannels = candidateChannels.filter(c => c !== NotificationChannel.WHATSAPP);
      }
    }

    // 2. User Preferences Overrides
    if (params.preferences && params.preferences.categories) {
      const catPrefs =
        typeof (params.preferences.categories as any).get === 'function'
          ? (params.preferences.categories as any).get(category)
          : (params.preferences.categories as any)[category];
      if (catPrefs) {
        candidateChannels = candidateChannels.filter(ch => {
          if (ch === NotificationChannel.INBOX) return true; // Inbox is always available
          return (catPrefs as any)[ch] !== false;
        });
      }
    }

    // 3. Quiet Hours Evaluation (applies ONLY to LOW priority or non-transactional items)
    if (
      (priority === NotificationPriority.LOW ||
        category === NotificationCategory.DIGESTS ||
        category === NotificationCategory.PROMOTIONS) &&
      params.preferences?.quietHours?.enabled
    ) {
      if (this.isWithinQuietHours(params.preferences.quietHours)) {
        this.logger.debug(`Quiet hours active. Suppressing non-critical push/sms/whatsapp.`);
        candidateChannels = candidateChannels.filter(
          ch => ch === NotificationChannel.INBOX || ch === NotificationChannel.EMAIL,
        );
      }
    }

    // 3. Transactional Safety Guard:
    // Critical categories (Booking confirmations, cancellations, refunds, KYC/account status)
    // CANNOT be completely silenced. If preferences disabled everything, ensure at least one remains active.
    const isTransactional =
      category === NotificationCategory.BOOKINGS ||
      category === NotificationCategory.REFUNDS ||
      priority === NotificationPriority.CRITICAL;

    if (isTransactional && candidateChannels.length === 0) {
      this.logger.warn(
        `Transactional guard: All channels were disabled for ${category}. Enforcing INBOX + PUSH fallback.`,
      );
      candidateChannels = [NotificationChannel.INBOX, NotificationChannel.PUSH];
    }

    // Guarantee INBOX is included for player/owner user notifications (unless channelsOverride explicitly specified channels)
    if (
      !candidateChannels.includes(NotificationChannel.INBOX) &&
      (!params.channelsOverride || params.channelsOverride.includes(NotificationChannel.INBOX))
    ) {
      candidateChannels.push(NotificationChannel.INBOX);
    }

    return {
      category,
      priority,
      channels: candidateChannels,
      fallbackAllowed: rule.fallbackAllowed ?? false,
    };
  }

  private isWithinQuietHours(quiet: { start: string; end: string; timezone?: string }): boolean {
    try {
      const tz = quiet.timezone || 'Asia/Kolkata';
      const now = new Date();
      // Format current time in user's timezone as HH:mm
      const timeStr = now.toLocaleTimeString('en-GB', {
        timeZone: tz,
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      });

      const nowParts = timeStr.split(':');
      const nowH = Number(nowParts[0] || 0);
      const nowM = Number(nowParts[1] || 0);
      const startParts = quiet.start.split(':');
      const startH = Number(startParts[0] || 0);
      const startM = Number(startParts[1] || 0);
      const endParts = quiet.end.split(':');
      const endH = Number(endParts[0] || 0);
      const endM = Number(endParts[1] || 0);

      const nowMinutes = nowH * 60 + nowM;
      const startMinutes = startH * 60 + startM;
      const endMinutes = endH * 60 + endM;

      if (startMinutes <= endMinutes) {
        return nowMinutes >= startMinutes && nowMinutes < endMinutes;
      } else {
        // Overnight quiet hours, e.g. 22:00 to 07:00
        return nowMinutes >= startMinutes || nowMinutes < endMinutes;
      }
    } catch {
      return false;
    }
  }
}
