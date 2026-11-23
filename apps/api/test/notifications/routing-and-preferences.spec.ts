import { describe, it, expect, beforeEach } from 'vitest';
import { NotificationRoutingService } from '../../src/modules/notifications/services/notification-routing.service';
import { NotificationCategory, NotificationChannel, NotificationPriority } from '@turfhub/shared';

describe('Notification Routing & Preferences Policy', () => {
  let service: NotificationRoutingService;

  beforeEach(() => {
    service = new NotificationRoutingService();
  });

  describe('Default Channel Matrix', () => {
    it('should route booking.confirmed to INBOX, PUSH, WHATSAPP, EMAIL by default for players when consent is granted', () => {
      const decision = service.resolveChannels({
        eventKey: 'booking.confirmed.player',
        templateKey: 'booking_confirmed_player',
        hasWhatsAppConsent: true,
      });

      expect(decision.channels).toEqual(
        expect.arrayContaining([
          NotificationChannel.INBOX,
          NotificationChannel.PUSH,
          NotificationChannel.WHATSAPP,
          NotificationChannel.EMAIL,
        ]),
      );
      expect(decision.category).toBe(NotificationCategory.BOOKINGS);
      expect(decision.priority).toBe(NotificationPriority.CRITICAL);
      expect(decision.fallbackAllowed).toBe(true);
    });

    it('should omit WHATSAPP if user has not granted whatsappConsent', () => {
      const decision = service.resolveChannels({
        eventKey: 'booking.confirmed.player',
        templateKey: 'booking_confirmed_player',
        hasWhatsAppConsent: false,
      });

      expect(decision.channels).not.toContain(NotificationChannel.WHATSAPP);
      expect(decision.channels).toContain(NotificationChannel.INBOX);
      expect(decision.channels).toContain(NotificationChannel.PUSH);
      expect(decision.channels).toContain(NotificationChannel.EMAIL);
    });
  });

  describe('User Preference Overrides', () => {
    it('should respect custom channel preferences if category allows it', () => {
      const customPreferences: any = {
        categories: {
          [NotificationCategory.BOOKINGS]: {
            PUSH: false,
            WHATSAPP: true,
            SMS: false,
            EMAIL: true,
            INBOX: true,
          },
        },
      };

      const decision = service.resolveChannels({
        eventKey: 'booking.confirmed.player',
        templateKey: 'booking_confirmed_player',
        hasWhatsAppConsent: true,
        preferences: customPreferences,
      });

      expect(decision.channels).not.toContain(NotificationChannel.PUSH);
      expect(decision.channels).toContain(NotificationChannel.WHATSAPP);
      expect(decision.channels).toContain(NotificationChannel.EMAIL);
      expect(decision.channels).toContain(NotificationChannel.INBOX);
    });
  });

  describe('Quiet Hours & Transactional Guard', () => {
    it('should suppress push and sms during quiet hours for LOW priority promotions', () => {
      const quietHoursPreferences: any = {
        quietHours: {
          enabled: true,
          start: '00:00',
          end: '23:59', // covers all times for testing
          timezone: 'Asia/Kolkata',
        },
      };

      const decision = service.resolveChannels({
        eventKey: 'owner.dailyDigest',
        templateKey: 'owner_daily_digest',
        priorityOverride: NotificationPriority.LOW,
        hasWhatsAppConsent: false,
        preferences: quietHoursPreferences,
      });

      // Push suppressed, INBOX and EMAIL allowed
      expect(decision.channels).not.toContain(NotificationChannel.PUSH);
      expect(decision.channels).toContain(NotificationChannel.INBOX);
    });

    it('should NEVER suppress transactional/critical notifications (CRITICAL priority / BOOKINGS) during quiet hours', () => {
      const quietHoursPreferences: any = {
        quietHours: {
          enabled: true,
          start: '00:00',
          end: '23:59',
          timezone: 'Asia/Kolkata',
        },
      };

      const decision = service.resolveChannels({
        eventKey: 'booking.confirmed.player',
        templateKey: 'booking_confirmed_player',
        hasWhatsAppConsent: true,
        preferences: quietHoursPreferences,
      });

      expect(decision.channels).toContain(NotificationChannel.PUSH);
      expect(decision.channels).toContain(NotificationChannel.WHATSAPP);
      expect(decision.channels).toContain(NotificationChannel.INBOX);
      expect(decision.channels).toContain(NotificationChannel.EMAIL);
    });
  });

  describe('Fallback Policy', () => {
    it('should allow SMS fallback for critical booking confirmations', () => {
      const decision = service.resolveChannels({
        eventKey: 'booking.confirmed.player',
        templateKey: 'booking_confirmed_player',
        hasWhatsAppConsent: true,
      });

      expect(decision.fallbackAllowed).toBe(true);
    });

    it('should not allow SMS fallback for reminders', () => {
      const decision = service.resolveChannels({
        eventKey: 'booking.reminder.120',
        templateKey: 'booking_reminder_120',
        hasWhatsAppConsent: false,
      });

      expect(decision.fallbackAllowed).toBe(false);
    });
  });
});
