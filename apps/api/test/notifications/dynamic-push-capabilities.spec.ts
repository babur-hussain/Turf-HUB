import { describe, it, expect, beforeEach, vi } from 'vitest';
import { Types } from 'mongoose';
import { BadRequestException } from '@nestjs/common';
import { NotificationCategory, NotificationChannel } from '@turfhub/shared';
import { NotificationRoutingService } from '../../src/modules/notifications/services/notification-routing.service';
import { FirebasePushProvider } from '../../src/modules/notifications/providers/push.provider';
import { AdminNotificationSettingsService } from '../../src/modules/notifications/services/admin-notification-settings.service';
import { AdminBroadcastService } from '../../src/modules/notifications/services/admin-broadcast.service';

describe('Dynamic Push Notifications, User Capabilities & Admin Policy', () => {
  describe('NotificationRoutingService dynamic capabilities & global policy', () => {
    let routing: NotificationRoutingService;

    beforeEach(() => {
      routing = new NotificationRoutingService();
    });

    it('suppresses PUSH when user master pushEnabled is false for normal events and disables sound/badge dynamically', () => {
      const res = routing.resolveChannels({
        eventKey: 'booking.reminder.120',
        templateKey: 'booking_reminder_120',
        hasWhatsAppConsent: false,
        preferences: {
          pushEnabled: false,
          capabilities: {
            soundEnabled: false,
            vibrationEnabled: false,
            badgeEnabled: false,
            richMediaEnabled: true,
          },
        } as any,
      });

      expect(res.channels).not.toContain(NotificationChannel.PUSH);
      expect(res.channels).toContain(NotificationChannel.INBOX);
      expect(res.pushOptions).toEqual({
        sound: false,
        vibration: false,
        badge: false,
        richMedia: true,
        highPriority: true,
      });
    });

    it('respects user waitlistAlerts and liveMatchAlerts capabilities', () => {
      const waitlistRes = routing.resolveChannels({
        eventKey: 'waitlist.slot_released',
        templateKey: 'waitlist_slot_released',
        hasWhatsAppConsent: false,
        preferences: {
          pushEnabled: true,
          capabilities: { waitlistAlerts: false },
        } as any,
      });
      expect(waitlistRes.channels).not.toContain(NotificationChannel.PUSH);

      const matchRes = routing.resolveChannels({
        eventKey: 'scoring.match.milestone',
        templateKey: 'scoring_match_milestone',
        hasWhatsAppConsent: false,
        preferences: {
          pushEnabled: true,
          capabilities: { liveMatchAlerts: false },
        } as any,
      });
      expect(matchRes.channels).not.toContain(NotificationChannel.PUSH);
    });

    it('honors global admin channel kill-switches and categoryOverride in broadcasts', () => {
      const blockedByGlobal = routing.resolveChannels({
        eventKey: 'admin.custom.broadcast',
        templateKey: 'admin_custom_broadcast',
        categoryOverride: NotificationCategory.BOOKINGS,
        hasWhatsAppConsent: false,
        globalPolicy: { pushEnabled: false },
      });
      expect(blockedByGlobal.channels).not.toContain(NotificationChannel.PUSH);

      const promoOptOut = routing.resolveChannels({
        eventKey: 'admin.custom.broadcast',
        templateKey: 'admin_custom_broadcast',
        categoryOverride: NotificationCategory.PROMOTIONS,
        hasWhatsAppConsent: false,
        preferences: {
          pushEnabled: true,
          categories: {
            PROMOTIONS: { PUSH: false, INBOX: false },
          },
        } as any,
      });
      expect(promoOptOut.channels).not.toContain(NotificationChannel.PUSH);
      expect(promoOptOut.channels).not.toContain(NotificationChannel.INBOX);
    });
  });

  describe('FirebasePushProvider dynamic payload options', () => {
    it('applies user sound, vibration, badgeCount, and priority dynamically to FCM & APNs payload', async () => {
      const sendEachForMulticast = vi.fn().mockResolvedValue({
        successCount: 1,
        responses: [{ success: true, messageId: 'msg_1' }],
      });
      const provider = new FirebasePushProvider({
        isReady: () => true,
        getMessaging: () => ({ sendEachForMulticast }),
      } as any);

      await provider.sendPush(
        { userId: 'u1', tokens: ['tok_1'] },
        {
          title: 'Slot Confirmed',
          body: 'Confirmed at Turf Arena',
          androidChannelId: 'bookings_channel',
          deepLink: 'turfhub://bookings/1',
          data: { bookingId: '1' },
        },
        'dedupe_1',
        { sound: false, vibration: false, badgeCount: 4, highPriority: true, priority: 'CRITICAL' },
      );

      expect(sendEachForMulticast).toHaveBeenCalledWith(
        expect.objectContaining({
          android: expect.objectContaining({
            priority: 'high',
            notification: expect.objectContaining({
              defaultSound: false,
              sound: undefined,
              defaultVibrateTimings: false,
              notificationCount: 4,
            }),
          }),
          apns: expect.objectContaining({
            payload: expect.objectContaining({
              aps: expect.objectContaining({
                badge: 4,
                'interruption-level': 'time-sensitive',
              }),
            }),
          }),
        }),
      );
      const sentPayload = sendEachForMulticast.mock.calls[0]![0];
      expect(sentPayload.apns.payload.aps.sound).toBeUndefined();
    });
  });

  describe('AdminNotificationSettingsService analytics & policy management', () => {
    const u1 = new Types.ObjectId();
    const u2 = new Types.ObjectId();

    it('aggregates device counts, capabilities adoption, and category opt-ins including defaults', async () => {
      const adminSettingModel: any = {
        findOne: vi.fn().mockReturnValue({ lean: async () => null }),
        findOneAndUpdate: vi.fn().mockReturnValue({
          lean: async () => ({
            notificationPolicy: { pushEnabled: true, maxPushPerUserPerHour: 15 },
            updatedAt: new Date(),
          }),
        }),
      };
      const userModel: any = {
        find: vi.fn().mockReturnValue({
          limit: () => ({
            lean: async () => [
              {
                _id: u1,
                fcmTokens: ['t1'],
                fcmTokenDetails: [{ token: 't1', platform: 'android' }],
                whatsappConsent: { granted: true },
              },
              {
                _id: u2,
                fcmTokens: ['t2'],
                fcmTokenDetails: [{ token: 't2', platform: 'ios' }],
                whatsappConsent: { granted: false },
              },
            ],
          }),
        }),
      };
      const prefModel: any = {
        find: vi.fn().mockReturnValue({
          limit: () => ({
            lean: async () => [
              {
                userId: u1,
                pushEnabled: false,
                quietHours: {
                  enabled: true,
                  start: '22:00',
                  end: '07:00',
                  timezone: 'Asia/Kolkata',
                },
                capabilities: {
                  soundEnabled: false,
                  liveMatchAlerts: false,
                  reminderLeadMinutes: 60,
                },
                categories: { PROMOTIONS: { PUSH: true, INBOX: true } },
              },
            ],
          }),
        }),
      };
      const deliveryModel: any = {
        aggregate: vi
          .fn()
          .mockResolvedValue([{ _id: { channel: 'PUSH', status: 'SENT' }, count: 14 }]),
      };

      const service = new AdminNotificationSettingsService(
        adminSettingModel,
        prefModel,
        userModel,
        deliveryModel,
      );

      const analytics = await service.getAnalytics();
      expect(analytics.totalUsers).toBe(2);
      expect(analytics.pushCapableUsers).toBe(2);
      expect(analytics.androidDevices).toBe(1);
      expect(analytics.iosDevices).toBe(1);
      expect(analytics.masterPushEnabledUsers).toBe(1);
      expect(analytics.quietHoursEnabledUsers).toBe(1);
      expect(analytics.whatsappOptedInUsers).toBe(1);
      expect(analytics.capabilitiesBreakdown.soundEnabled).toBe(1);
      expect(analytics.capabilitiesBreakdown.liveMatchAlerts).toBe(1);
      expect(analytics.capabilitiesBreakdown.reminderLeadMinutes[60]).toBe(1);
      expect(analytics.capabilitiesBreakdown.reminderLeadMinutes[120]).toBe(1);
      expect(analytics.categoryChannelOptIns.PROMOTIONS!.PUSH).toBe(1);
      expect(analytics.deliveryLast24h.PUSH!.SENT).toBe(14);
    });

    it('prevents admin from disabling all channels on critical BOOKINGS category', async () => {
      const userModel: any = {
        findById: vi.fn().mockReturnValue({ lean: async () => ({ _id: u1 }) }),
      };
      const service = new AdminNotificationSettingsService(
        {} as any,
        {} as any,
        userModel,
        {} as any,
      );

      await expect(
        service.updateUserPreferencesAsAdmin(u1.toHexString(), {
          categories: {
            BOOKINGS: { PUSH: false, INBOX: false, WHATSAPP: false, EMAIL: false, SMS: false },
          },
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('AdminBroadcastService preference-aware preview', () => {
    it('computes dynamic opted-in vs suppressed counts using user preferences', async () => {
      const u1 = new Types.ObjectId();
      const u2 = new Types.ObjectId();
      const userModel: any = {
        countDocuments: vi.fn().mockResolvedValueOnce(2).mockResolvedValueOnce(2),
        find: vi.fn().mockReturnValue({
          limit: () => ({
            lean: () => ({
              exec: async () => [
                { _id: u1, fcmTokens: ['t1'], whatsappConsent: { granted: false } },
                { _id: u2, fcmTokens: ['t2'], whatsappConsent: { granted: false } },
              ],
            }),
          }),
        }),
      };
      const prefModel: any = {
        find: vi.fn().mockReturnValue({
          lean: () => ({
            exec: async () => [
              {
                userId: u1,
                pushEnabled: true,
                categories: { PROMOTIONS: { PUSH: true, INBOX: true } },
              },
              {
                userId: u2,
                pushEnabled: true,
                categories: { PROMOTIONS: { PUSH: false, INBOX: false } },
              },
            ],
          }),
        }),
      };

      const service = new AdminBroadcastService(
        {} as any,
        userModel,
        {} as any,
        prefModel,
        new NotificationRoutingService(),
      );

      const preview = await service.previewAudience({
        targetType: 'PUSH_ENABLED',
        category: NotificationCategory.PROMOTIONS,
        respectUserPreferences: true,
      });

      expect(preview.targetedUsers).toBe(2);
      expect(preview.optedInPushUsers).toBe(1);
      expect(preview.optedInInboxUsers).toBe(1);
      expect(preview.suppressedByPreferenceUsers).toBe(1);
    });
  });
});
