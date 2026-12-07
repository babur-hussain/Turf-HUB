import { Injectable, Logger } from '@nestjs/common';
import { NotificationCategory, NotificationChannel, NotificationPriority } from '@turfhub/shared';
import { DEFAULT_CHANNEL_MATRIX, RouteRule } from './routing-matrix';
import { NotificationPreferenceDocument } from '../schemas/notification-preference.schema';
import { GlobalNotificationPolicy } from '../../admin/schemas/admin-settings.schema';

export interface PushDeliveryOptions {
  sound: boolean;
  vibration: boolean;
  badge: boolean;
  richMedia: boolean;
  highPriority: boolean;
}

export interface ResolvedRouting {
  category: NotificationCategory;
  priority: NotificationPriority;
  channels: NotificationChannel[];
  fallbackAllowed: boolean;
  pushOptions: PushDeliveryOptions;
}

@Injectable()
export class NotificationRoutingService {
  private readonly logger = new Logger(NotificationRoutingService.name);

  resolveChannels(params: {
    eventKey: string;
    templateKey: string;
    categoryOverride?: NotificationCategory;
    priorityOverride?: NotificationPriority;
    channelsOverride?: NotificationChannel[];
    preferences?: NotificationPreferenceDocument | null;
    globalPolicy?: Partial<GlobalNotificationPolicy> | null;
    respectUserPreferences?: boolean;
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
    const category = params.categoryOverride || rule.category;
    const respectPreferences = params.respectUserPreferences !== false;
    const policy = params.globalPolicy || {};
    let candidateChannels = params.channelsOverride
      ? [...params.channelsOverride]
      : [...rule.defaultChannels];

    // 0. Global Admin Platform Channel Switches
    const channelGlobalFlag: Record<NotificationChannel, boolean> = {
      [NotificationChannel.PUSH]: policy.pushEnabled !== false,
      [NotificationChannel.WHATSAPP]: policy.whatsappEnabled !== false,
      [NotificationChannel.EMAIL]: policy.emailEnabled !== false,
      [NotificationChannel.SMS]: policy.smsEnabled !== false,
      [NotificationChannel.INBOX]: policy.inboxEnabled !== false,
    };
    candidateChannels = candidateChannels.filter(ch => channelGlobalFlag[ch] !== false);

    // 1. WhatsApp consent check: Must have explicit recorded opt-in,
    // OR explicit channelsOverride (user tapped 'Send WhatsApp Pass')
    const isExplicitWhatsAppRequest = params.channelsOverride?.includes(
      NotificationChannel.WHATSAPP,
    );

    if (candidateChannels.includes(NotificationChannel.WHATSAPP)) {
      if (!params.hasWhatsAppConsent && !isExplicitWhatsAppRequest) {
        candidateChannels = candidateChannels.filter(c => c !== NotificationChannel.WHATSAPP);
      }
    }

    const prefs: any = params.preferences;
    const caps = prefs?.capabilities || {};

    // 2. Master user Push switch & granular capability switches
    let pushSuppressedByCapability = false;
    if (respectPreferences && prefs) {
      if (prefs.pushEnabled === false && priority !== NotificationPriority.CRITICAL) {
        candidateChannels = candidateChannels.filter(ch => ch !== NotificationChannel.PUSH);
        pushSuppressedByCapability = true;
      }
      if (params.eventKey === 'waitlist.slot_released' && caps.waitlistAlerts === false) {
        candidateChannels = candidateChannels.filter(ch => ch !== NotificationChannel.PUSH);
        pushSuppressedByCapability = true;
      }
      if (params.eventKey.startsWith('scoring.') && caps.liveMatchAlerts === false) {
        candidateChannels = candidateChannels.filter(ch => ch !== NotificationChannel.PUSH);
        pushSuppressedByCapability = true;
      }
      if (
        category === NotificationCategory.BOOKINGS &&
        caps.bookingAlerts === false &&
        priority !== NotificationPriority.CRITICAL
      ) {
        candidateChannels = candidateChannels.filter(ch => ch !== NotificationChannel.PUSH);
        pushSuppressedByCapability = true;
      }
    }

    // 3. Per-Category User Preference Overrides
    if (respectPreferences && prefs && prefs.categories) {
      const catPrefs =
        typeof prefs.categories.get === 'function'
          ? prefs.categories.get(category)
          : prefs.categories[category];
      if (catPrefs) {
        candidateChannels = candidateChannels.filter(ch => {
          if (ch === NotificationChannel.INBOX) {
            // Transactional inbox items cannot be hidden completely, promotions can follow INBOX toggle
            return category === NotificationCategory.PROMOTIONS
              ? (catPrefs as any).INBOX !== false
              : true;
          }
          return (catPrefs as any)[ch] !== false;
        });
      }
    }

    // 4. Quiet Hours Evaluation
    const isCritical = priority === NotificationPriority.CRITICAL;
    const allowQuietHoursBypass = policy.allowQuietHoursBypassForCritical !== false;
    const quietHoursApplies =
      respectPreferences &&
      Boolean(prefs?.quietHours?.enabled) &&
      (!isCritical || !allowQuietHoursBypass) &&
      (priority === NotificationPriority.LOW ||
        category === NotificationCategory.DIGESTS ||
        category === NotificationCategory.PROMOTIONS ||
        category === NotificationCategory.REMINDERS);

    const inQuietHours =
      Boolean(prefs?.quietHours?.enabled) && this.isWithinQuietHours(prefs.quietHours);

    if (quietHoursApplies && inQuietHours) {
      this.logger.debug('Quiet hours active. Suppressing non-critical audible push/sms/whatsapp.');
      candidateChannels = candidateChannels.filter(
        ch => ch === NotificationChannel.INBOX || ch === NotificationChannel.EMAIL,
      );
    }

    // 5. Transactional Safety Guard:
    // Critical categories (Booking confirmations, cancellations, refunds, KYC/account status)
    // CANNOT be completely silenced.
    const isCapabilityOptOutEvent =
      pushSuppressedByCapability &&
      (params.eventKey === 'waitlist.slot_released' || params.eventKey.startsWith('scoring.'));
    const isTransactional =
      !isCapabilityOptOutEvent &&
      (category === NotificationCategory.BOOKINGS ||
        category === NotificationCategory.REFUNDS ||
        priority === NotificationPriority.CRITICAL);

    if (isTransactional && candidateChannels.length === 0) {
      this.logger.warn(
        `Transactional guard: All channels were disabled for ${category}. Enforcing INBOX + PUSH fallback.`,
      );
      candidateChannels = [
        NotificationChannel.INBOX,
        ...(policy.pushEnabled === false || pushSuppressedByCapability
          ? []
          : [NotificationChannel.PUSH]),
      ];
    }

    // Guarantee INBOX is included for player/owner user notifications unless explicitly excluded
    if (
      channelGlobalFlag[NotificationChannel.INBOX] &&
      !candidateChannels.includes(NotificationChannel.INBOX) &&
      (!params.channelsOverride || params.channelsOverride.includes(NotificationChannel.INBOX)) &&
      category !== NotificationCategory.PROMOTIONS &&
      !isCapabilityOptOutEvent
    ) {
      candidateChannels.push(NotificationChannel.INBOX);
    }

    const pushOptions: PushDeliveryOptions = {
      sound:
        (caps.soundEnabled ?? policy.defaultSoundEnabled ?? true) !== false &&
        !(inQuietHours && !isCritical),
      vibration: (caps.vibrationEnabled ?? true) !== false && !(inQuietHours && !isCritical),
      badge: (caps.badgeEnabled ?? policy.defaultBadgeEnabled ?? true) !== false,
      richMedia: (caps.richMediaEnabled ?? policy.defaultRichMediaEnabled ?? true) !== false,
      highPriority: isCritical || priority === NotificationPriority.NORMAL,
    };

    return {
      category,
      priority,
      channels: candidateChannels,
      fallbackAllowed: rule.fallbackAllowed ?? false,
      pushOptions,
    };
  }

  isWithinQuietHours(quiet: { start: string; end: string; timezone?: string }): boolean {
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
