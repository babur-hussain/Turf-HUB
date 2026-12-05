import { describe, it, expect, beforeEach, vi } from 'vitest';
import { FirebasePushProvider } from '../../src/modules/notifications/providers/push.provider';
import { SesEmailProvider } from '../../src/modules/notifications/providers/email.provider';
import { SesWebhookController } from '../../src/modules/notifications/webhooks/ses-webhook.controller';
import { NotificationConsumerService } from '../../src/modules/notifications/queues/notification-consumer.service';
import {
  DeliveryStatus,
  EmailSuppressionReason,
  NotificationCategory,
  NotificationChannel,
  NotificationPriority,
} from '@turfhub/shared';

describe('Channel Providers, Suppressions & Fallback Ladder', () => {
  describe('FCM Push Provider', () => {
    let firebaseAdmin: any;
    let pushProvider: FirebasePushProvider;

    beforeEach(() => {
      firebaseAdmin = {
        getMessaging: vi.fn(),
        isReady: vi.fn().mockReturnValue(true),
      };
      pushProvider = new FirebasePushProvider(firebaseAdmin);
    });

    it('should chunk >500 tokens into batches and extract invalid tokens', async () => {
      // 600 tokens
      const tokens = Array.from({ length: 600 }, (_, i) => `fcm_token_${i}`);
      const invalidToken = tokens[10];

      const sendEachForMulticastMock = vi
        .fn()
        .mockResolvedValueOnce({
          successCount: 499,
          failureCount: 1,
          responses: [
            ...Array.from({ length: 10 }, () => ({ success: true, messageId: 'msg_ok' })),
            {
              success: false,
              error: { code: 'messaging/registration-token-not-registered' },
            },
            ...Array.from({ length: 489 }, () => ({ success: true, messageId: 'msg_ok' })),
          ],
        })
        .mockResolvedValueOnce({
          successCount: 100,
          failureCount: 0,
          responses: Array.from({ length: 100 }, () => ({ success: true, messageId: 'msg_ok2' })),
        });

      firebaseAdmin.getMessaging.mockReturnValue({
        sendEachForMulticast: sendEachForMulticastMock,
      });

      const result = await pushProvider.sendPush(
        { userId: '507f1f77bcf86cd799439011', tokens },
        {
          title: 'Game On',
          body: 'Your slot starts in 30 mins',
          androidChannelId: 'reminders_channel',
        },
        'dedupe_push',
      );

      expect(sendEachForMulticastMock).toHaveBeenCalledTimes(2); // 500 + 100
      expect(result.invalidTokens).toContain(invalidToken);
    });
  });

  describe('SES Email & Suppression Webhook', () => {
    let suppressionModel: any;
    let sesController: SesWebhookController;
    let configService: any;
    let sesProvider: SesEmailProvider;

    beforeEach(() => {
      suppressionModel = {
        findOne: vi.fn(),
        updateOne: vi.fn().mockResolvedValue({ upsertedCount: 1 }),
      };
      configService = {
        get: vi.fn((k: string) => (k === 'NOTIFICATIONS_MODE' ? 'mock' : null)),
      };
      sesController = new SesWebhookController(suppressionModel);
      sesProvider = new SesEmailProvider(configService, suppressionModel);
    });

    it('should add bounced email address to suppression list when receiving SNS bounce', async () => {
      vi.spyOn(sesController as any, 'verifySnsSignature').mockResolvedValueOnce(true);
      const snsEnvelope = {
        Type: 'Notification',
        Message: JSON.stringify({
          notificationType: 'Bounce',
          bounce: {
            bounceType: 'Permanent',
            bouncedRecipients: [{ emailAddress: 'bounce@example.com' }],
          },
        }),
      };

      const res = await sesController.handleSesWebhook(snsEnvelope);
      expect(res).toBe('OK');

      expect(suppressionModel.updateOne).toHaveBeenCalledWith(
        { email: 'bounce@example.com' },
        {
          $set: expect.objectContaining({
            reason: EmailSuppressionReason.BOUNCE,
          }),
        },
        { upsert: true },
      );
    });

    it('should skip sending email when recipient is on suppression list', async () => {
      suppressionModel.findOne.mockResolvedValue({
        email: 'bounce@example.com',
        reason: EmailSuppressionReason.BOUNCE,
      });

      const res = await sesProvider.sendEmail(
        'bounce@example.com',
        {
          subject: 'Test Subject',
          html: '<p>Hello</p>',
          text: 'Hello',
        },
        'dedupe_test',
      );

      expect(res.suppressed).toBe(true);
      expect(res.success).toBe(true);
    });
  });

  describe('WhatsApp to SMS Fallback Ladder', () => {
    let deliveryModel: any;
    let userModel: any;
    let notificationModel: any;
    let waTemplateModel: any;
    let configService: any;
    let waProvider: any;
    let smsProvider: any;
    let redisService: any;
    let consumer: NotificationConsumerService;

    beforeEach(() => {
      const mockDeliveryInstance = {
        _id: 'del_sms_fallback_123',
        save: vi.fn().mockResolvedValue(true),
        status: DeliveryStatus.QUEUED,
      };
      deliveryModel = vi.fn().mockImplementation(() => mockDeliveryInstance);
      (deliveryModel as any).findById = vi.fn();
      (deliveryModel as any).findOne = vi.fn().mockResolvedValue(null);

      userModel = { findById: vi.fn() };
      notificationModel = {};
      waTemplateModel = {
        findOne: vi.fn().mockResolvedValue({ status: 'APPROVED' }),
      };
      redisService = {
        incr: vi.fn().mockResolvedValue(1),
        expire: vi.fn().mockResolvedValue(1),
      };

      configService = {
        get: vi.fn((key: string) => {
          if (key === 'SMS_FALLBACK_ENABLED') return true;
          return null;
        }),
      };

      waProvider = {
        sendWhatsApp: vi.fn().mockResolvedValue({
          success: false,
          error: {
            code: 131026,
            message: 'Message undeliverable - phone number not on WhatsApp',
            isPermanent: true,
          },
        }),
      };

      smsProvider = {
        sendSms: vi.fn().mockResolvedValue({ success: true, messageId: 'sms_msg_123' }),
      };

      consumer = new NotificationConsumerService(
        deliveryModel,
        userModel,
        notificationModel,
        waTemplateModel,
        redisService,
        {} as any,
        {} as any,
        waProvider,
        waProvider,
        {} as any,
        {} as any,
        smsProvider,
        smsProvider,
        configService,
      );
      consumer.setProviders({ whatsapp: waProvider, sms: smsProvider });
    });

    it('should trigger SMS fallback when WhatsApp permanently fails (code 131026) and fallback is allowed', async () => {
      const waDeliveryDoc = {
        _id: 'del_wa_1',
        channel: NotificationChannel.WHATSAPP,
        recipient: '+919876543210',
        templateKey: 'booking_confirmed_player',
        language: 'en',
        data: {
          bookingId: 'bk_1',
          bookingCode: 'TH-1',
          venueName: 'Arena',
          groundName: 'G1',
          date: '2026-11-25',
          time: '18:00',
          totalRupees: '1000',
          sport: 'Football',
        },
        fallbackAllowed: true,
        dedupeKey: 'dedupe_bk_1_wa',
        status: DeliveryStatus.QUEUED,
        save: vi.fn().mockResolvedValue(true),
      };

      const smsDeliveryDoc = {
        _id: 'del_sms_fallback_123',
        channel: NotificationChannel.SMS,
        recipient: '+919876543210',
        templateKey: 'booking_confirmed_player',
        language: 'en',
        data: waDeliveryDoc.data,
        fallbackAllowed: false,
        dedupeKey: 'dedupe_bk_1_wa_fb_sms',
        status: DeliveryStatus.QUEUED,
        save: vi.fn().mockResolvedValue(true),
      };

      (deliveryModel as any).findById
        .mockResolvedValueOnce(waDeliveryDoc)
        .mockResolvedValueOnce(smsDeliveryDoc);

      await consumer.processJob({
        deliveryId: 'del_wa_1',
        channel: NotificationChannel.WHATSAPP,
        recipient: '+919876543210',
        templateKey: 'booking_confirmed_player',
        language: 'en',
        data: waDeliveryDoc.data,
        category: NotificationCategory.BOOKINGS,
        priority: NotificationPriority.CRITICAL,
        fallbackAllowed: true,
        dedupeKey: 'dedupe_bk_1_wa',
      });

      // WA failed permanently
      expect(waDeliveryDoc.status).toBe(DeliveryStatus.FAILED);
      expect(waDeliveryDoc.save).toHaveBeenCalled();

      // SMS fallback triggered and sent
      expect(smsProvider.sendSms).toHaveBeenCalledWith(
        '+919876543210',
        expect.objectContaining({
          text: expect.any(String),
        }),
        expect.any(String),
      );
    });

    it('should block unapproved DB templates even when textFallback exists', async () => {
      waTemplateModel.findOne.mockResolvedValueOnce({
        name: 'th_booking_confirmed_player_v1',
        status: 'PENDING',
      });

      const waDeliveryDoc = {
        _id: 'del_wa_pending_1',
        channel: NotificationChannel.WHATSAPP,
        recipient: '+919876543210',
        templateKey: 'booking_confirmed_player',
        language: 'en',
        data: {
          bookingId: 'bk_1',
          bookingCode: 'TH-1',
          venueName: 'Arena',
          groundName: 'G1',
          date: '2026-11-25',
          time: '18:00',
          totalRupees: '1000',
          sport: 'Football',
        },
        fallbackAllowed: false,
        dedupeKey: 'dedupe_bk_pending_wa',
        status: DeliveryStatus.QUEUED,
        save: vi.fn().mockResolvedValue(true),
      };

      (deliveryModel as any).findById.mockResolvedValueOnce(waDeliveryDoc);

      await consumer.processJob({
        deliveryId: 'del_wa_pending_1',
        channel: NotificationChannel.WHATSAPP,
        recipient: '+919876543210',
        templateKey: 'booking_confirmed_player',
        language: 'en',
        data: waDeliveryDoc.data,
        category: NotificationCategory.BOOKINGS,
        priority: NotificationPriority.CRITICAL,
        fallbackAllowed: false,
        dedupeKey: 'dedupe_bk_pending_wa',
      });

      expect(waProvider.sendWhatsApp).not.toHaveBeenCalled();
      expect(waDeliveryDoc.status).toBe(DeliveryStatus.FAILED);
      expect((waDeliveryDoc as any).error?.code).toBe('TEMPLATE_NOT_APPROVED');
    });

    it('should dispatch admin-configured approved template from venue automation settings', async () => {
      const venueModelMock: any = {
        findById: vi.fn().mockResolvedValue({
          _id: 'venue_1',
          whatsappSettings: {
            enabled: true,
            apiKey: 'lf_key',
            apiSecret: 'lf_sec',
            automation: {
              notifyHostOnBooking: true,
              hostTemplateName: 'custom_admin_approved_v2',
            },
            customTemplates: [
              { name: 'custom_admin_approved_v2', status: 'APPROVED', language: 'en' },
            ],
          },
        }),
      };

      const lfMock: any = {
        sendWhatsApp: vi.fn().mockResolvedValue({ success: true, messageId: 'wamid_custom_1' }),
      };

      const venueConsumer = new NotificationConsumerService(
        deliveryModel,
        userModel,
        notificationModel,
        waTemplateModel,
        redisService,
        {} as any,
        {} as any,
        waProvider,
        waProvider,
        {} as any,
        {} as any,
        smsProvider,
        smsProvider,
        configService,
        lfMock,
        venueModelMock,
      );

      const waDeliveryDoc = {
        _id: 'del_wa_custom_1',
        channel: NotificationChannel.WHATSAPP,
        recipient: '+919876543210',
        templateKey: 'booking_confirmed_player',
        language: 'en',
        data: {
          bookingId: 'bk_1',
          venueId: 'venue_1',
          bookingCode: 'TH-1',
          venueName: 'Arena',
          groundName: 'G1',
          date: '2026-11-25',
          time: '18:00',
          totalRupees: '1000',
          sport: 'Football',
        },
        fallbackAllowed: false,
        dedupeKey: 'dedupe_bk_custom_wa',
        status: DeliveryStatus.QUEUED,
        save: vi.fn().mockResolvedValue(true),
      };

      (deliveryModel as any).findById.mockResolvedValueOnce(waDeliveryDoc);

      await venueConsumer.processJob({
        deliveryId: 'del_wa_custom_1',
        channel: NotificationChannel.WHATSAPP,
        recipient: '+919876543210',
        templateKey: 'booking_confirmed_player',
        language: 'en',
        data: waDeliveryDoc.data,
        category: NotificationCategory.BOOKINGS,
        priority: NotificationPriority.CRITICAL,
        fallbackAllowed: false,
        dedupeKey: 'dedupe_bk_custom_wa',
      });

      expect(lfMock.sendWhatsApp).toHaveBeenCalledWith(
        '+919876543210',
        expect.objectContaining({
          templateName: 'custom_admin_approved_v2',
        }),
        'dedupe_bk_custom_wa',
        expect.objectContaining({
          apiKey: 'lf_key',
        }),
      );
      expect(waDeliveryDoc.status).toBe(DeliveryStatus.SENT);
    });
  });
});
