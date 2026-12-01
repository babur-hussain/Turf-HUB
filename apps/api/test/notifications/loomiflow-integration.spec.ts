import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import * as crypto from 'crypto';
import { ForbiddenException } from '@nestjs/common';
import { DeliveryStatus } from '@turfhub/shared';
import { LoomiFlowWhatsAppProvider } from '../../src/modules/notifications/providers/loomiflow-whatsapp.provider';
import { LoomiFlowWebhookController } from '../../src/modules/notifications/webhooks/loomiflow-webhook.controller';
import { LoomiFlowWebhookProcessor } from '../../src/modules/notifications/webhooks/loomiflow-webhook.processor';

describe('LoomiFlow WhatsApp Gateway Integration & Webhook Assistant', () => {
  const TEST_API_KEY = 'lf_live_key_999';
  const TEST_API_SECRET = 'lf_secret_hmac_secret_888';
  const TEST_WEBHOOK_SECRET = 'lf_webhook_secret_777';

  let configService: any;
  let provider: LoomiFlowWhatsAppProvider;
  let processor: any;
  let controller: LoomiFlowWebhookController;

  let deliveryModel: any;
  let userModel: any;
  let bookingModel: any;
  let venueModel: any;
  let consumerService: any;
  let realProcessor: LoomiFlowWebhookProcessor;

  beforeEach(() => {
    configService = {
      get: vi.fn((key: string) => {
        if (key === 'LOOMIFLOW_API_KEY') return TEST_API_KEY;
        if (key === 'LOOMIFLOW_API_SECRET') return TEST_API_SECRET;
        if (key === 'LOOMIFLOW_WEBHOOK_SECRET') return TEST_WEBHOOK_SECRET;
        if (key === 'LOOMIFLOW_API_URL') return 'https://loomiflow.test';
        return null;
      }),
    };

    provider = new LoomiFlowWhatsAppProvider(configService);

    processor = {
      processPayload: vi.fn().mockResolvedValue(true),
    };

    venueModel = {
      findById: vi.fn().mockImplementation((id: string) => {
        if (id === 'venue_123') {
          return Promise.resolve({
            _id: 'venue_123',
            id: 'venue_123',
            name: 'Wankhede Arena',
            contact: '+919876543210',
            whatsappSettings: {
              enabled: true,
              apiKey: 'lf_venue_key_123',
              apiSecret: 'lf_venue_sec_123',
              webhookSecret: 'venue_wh_secret_xyz',
            },
          });
        }
        return Promise.resolve(null);
      }),
    };

    controller = new LoomiFlowWebhookController(configService, processor, venueModel);

    deliveryModel = {
      findOne: vi.fn(),
      save: vi.fn(),
    };

    userModel = {
      findOne: vi.fn(),
      findOneAndUpdate: vi.fn().mockResolvedValue({ _id: '507f1f77bcf86cd799439011' }),
    };

    bookingModel = {
      findOne: vi.fn().mockReturnValue({
        sort: vi.fn().mockReturnValue({
          exec: vi.fn().mockResolvedValue({
            _id: '607f1f77bcf86cd799439022',
            bookingCode: 'TH-9900',
            venueName: 'Camp Nou Arena',
            groundName: 'Pitch 1',
            sport: 'Football',
            startTime: new Date('2026-12-01T18:00:00Z'),
            endTime: new Date('2026-12-01T19:00:00Z'),
          }),
        }),
      }),
    };

    consumerService = {
      triggerSmsFallback: vi.fn().mockResolvedValue(true),
    };

    realProcessor = new LoomiFlowWebhookProcessor(
      deliveryModel,
      userModel,
      bookingModel,
      consumerService,
      provider,
    );
  });

  describe('1. LoomiFlow WhatsApp Provider (Outbound Dispatch)', () => {
    afterEach(() => {
      vi.restoreAllMocks();
    });

    it('should reject invalid phone numbers immediately', async () => {
      const result = await provider.sendWhatsApp(
        '1234',
        {
          templateName: 'test',
          languageCode: 'en',
          components: [],
          textFallback: 'Hello',
        },
        'dedupe_1',
      );

      expect(result.success).toBe(false);
      expect(result.error?.code).toBe('INVALID_PHONE_NUMBER');
    });

    it('should simulate dispatch in mock mode when API key is missing', async () => {
      const mockConfig: any = { get: vi.fn(() => null) };
      const mockProvider = new LoomiFlowWhatsAppProvider(mockConfig);

      const result = await mockProvider.sendWhatsApp(
        '+919876543210',
        {
          templateName: 'booking_confirmed_player',
          languageCode: 'en',
          components: [],
          textFallback: 'Booking Confirmed',
        },
        'dedupe_mock_1',
      );

      expect(result.success).toBe(true);
      expect(result.messageId).toContain('loomiflow_mock');
    });

    it('should sign request with HMAC-SHA256 and invoke LoomiFlow API for APPROVED templates only', async () => {
      let capturedHeaders: any = null;
      let capturedBody: any = null;

      vi.spyOn(global, 'fetch').mockImplementation(async (url: any, opts: any) => {
        const urlStr = String(url);
        if (urlStr.includes('/external/templates')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              success: true,
              data: [
                {
                  name: 'th_booking_confirmed_player_v1',
                  language: 'en',
                  status: 'APPROVED',
                  components: [
                    { type: 'BODY', text: 'Booking ID: #{{1}}' },
                  ],
                },
              ],
            }),
          } as any;
        }
        capturedHeaders = opts.headers;
        capturedBody = JSON.parse(opts.body);
        return {
          ok: true,
          status: 200,
          json: async () => ({
            success: true,
            messageId: 'wamid.HBgL102030',
          }),
        } as any;
      });

      const result = await provider.sendWhatsApp(
        '+919876543210',
        {
          templateName: 'th_booking_confirmed_player_v1',
          languageCode: 'en',
          components: [{ type: 'body', parameters: [{ type: 'text', text: 'TH-1234' }] }],
          textFallback: 'Booking Confirmed TH-1234',
        },
        'dedupe_live_1',
      );

      expect(result.success).toBe(true);
      expect(result.messageId).toBe('wamid.HBgL102030');
      expect(capturedHeaders['x-api-key']).toBe(TEST_API_KEY);
      expect(capturedHeaders['x-signature']).toBeDefined();
      expect(capturedBody.to).toBe('919876543210');
      expect(capturedBody.templateName).toBe('th_booking_confirmed_player_v1');
    });

    it('should block unapproved templates and never fall back to plain-text send-message', async () => {
      const calls: string[] = [];
      vi.spyOn(global, 'fetch').mockImplementation(async (url: any) => {
        const urlStr = String(url);
        calls.push(urlStr);
        if (urlStr.includes('/external/templates')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              success: true,
              data: [
                {
                  name: 'unapproved_template',
                  language: 'en',
                  status: 'PENDING',
                  components: [],
                },
              ],
            }),
          } as any;
        }
        return {
          ok: false,
          status: 400,
          json: async () => ({ error: 'Should not call send-message' }),
        } as any;
      });

      const result = await provider.sendWhatsApp(
        '+919876543210',
        {
          templateName: 'unapproved_template',
          languageCode: 'en',
          components: [],
          textFallback: 'Fallback text pass details',
        },
        'dedupe_block_unapproved_1',
      );

      expect(result.success).toBe(false);
      expect(result.error?.code).toBe('TEMPLATE_NOT_APPROVED');
      expect(result.error?.isPermanent).toBe(true);
      expect(calls.some(u => u.includes('/send-message'))).toBe(false);
      expect(calls.some(u => u.includes('/send-template'))).toBe(false);
    });
  });

  describe('2. LoomiFlow Webhook Controller (Signature Verification)', () => {
    it('should accept valid webhook with correct HMAC-SHA256 signature', async () => {
      const payload = {
        event: 'message.status',
        metaMessageId: 'wamid.HBgL123',
        status: 'DELIVERED',
      };
      const rawPayload = Buffer.from(JSON.stringify(payload), 'utf8');
      const signature = crypto
        .createHmac('sha256', TEST_WEBHOOK_SECRET)
        .update(rawPayload)
        .digest('hex');

      const req: any = { rawBody: rawPayload };
      const res = await controller.handleWebhook(payload, signature, req);

      expect(res.success).toBe(true);
      expect(processor.processPayload).toHaveBeenCalledWith(payload);
    });

    it('should reject webhook with tampered or mismatched signature', async () => {
      const payload = { event: 'message.status', status: 'DELIVERED' };
      const req: any = { rawBody: Buffer.from(JSON.stringify(payload), 'utf8') };

      await expect(controller.handleWebhook(payload, 'wrong_hex_signature', req)).rejects.toThrow(
        ForbiddenException,
      );
    });
  });

  describe('3. LoomiFlow Webhook Processor (Status Updates & Conversational Bot)', () => {
    it('should mark delivery as DELIVERED upon message.status update', async () => {
      const mockDelivery = {
        _id: '507f1f77bcf86cd799439011',
        status: DeliveryStatus.SENT,
        save: vi.fn().mockResolvedValue(true),
      };
      deliveryModel.findOne.mockResolvedValue(mockDelivery);

      await realProcessor.handleStatusUpdate({
        metaMessageId: 'wamid.HBgL123',
        status: 'DELIVERED',
      });

      expect(mockDelivery.status).toBe(DeliveryStatus.DELIVERED);
      expect(mockDelivery.save).toHaveBeenCalled();
    });

    it('should trigger SMS fallback on permanent FAILED delivery status', async () => {
      const mockDelivery = {
        _id: '507f1f77bcf86cd799439011',
        channel: 'WHATSAPP',
        recipient: '+919876543210',
        templateKey: 'booking_confirmed_player',
        dedupeKey: 'bk_123',
        data: {},
        status: DeliveryStatus.SENT,
        save: vi.fn().mockResolvedValue(true),
      };
      deliveryModel.findOne.mockResolvedValue(mockDelivery);

      await realProcessor.handleStatusUpdate({
        metaMessageId: 'wamid.HBgL123',
        status: 'FAILED',
        errorMessage: 'Number not on WhatsApp',
      });

      expect(mockDelivery.status).toBe(DeliveryStatus.FAILED);
      expect(consumerService.triggerSmsFallback).toHaveBeenCalled();
    });

    it('should revoke WhatsApp consent on STOP message', async () => {
      vi.spyOn(provider, 'sendWhatsApp').mockResolvedValue({ success: true });

      await realProcessor.handleIncomingMessage({
        from: '919876543210',
        text: 'STOP',
      });

      expect(userModel.findOneAndUpdate).toHaveBeenCalledWith(
        { phone: '+919876543210' },
        expect.objectContaining({
          $set: expect.objectContaining({ 'whatsappConsent.granted': false }),
        }),
        { new: true },
      );
    });

    it('should restore WhatsApp consent on START message', async () => {
      vi.spyOn(provider, 'sendWhatsApp').mockResolvedValue({ success: true });

      await realProcessor.handleIncomingMessage({
        from: '919876543210',
        text: 'START',
      });

      expect(userModel.findOneAndUpdate).toHaveBeenCalledWith(
        { phone: '+919876543210' },
        expect.objectContaining({
          $set: expect.objectContaining({ 'whatsappConsent.granted': true }),
        }),
        { new: true },
      );
    });

    it('should return match pass details on STATUS / BOOKING inquiry', async () => {
      const sendSpy = vi.spyOn(provider, 'sendWhatsApp').mockResolvedValue({ success: true });

      await realProcessor.handleIncomingMessage({
        from: '919876543210',
        text: 'STATUS',
      });

      expect(sendSpy).toHaveBeenCalled();
      const textFallback = sendSpy.mock.calls[0]![1].textFallback;
      expect(textFallback).toContain('TH-9900');
      expect(textFallback).toContain('Camp Nou Arena');
      expect(textFallback).toContain('Pitch 1');
    });

    it('should return help options on HELP inquiry', async () => {
      const sendSpy = vi.spyOn(provider, 'sendWhatsApp').mockResolvedValue({ success: true });

      await realProcessor.handleIncomingMessage({
        from: '919876543210',
        text: 'HELP',
      });

      expect(sendSpy).toHaveBeenCalled();
      const textFallback = sendSpy.mock.calls[0]![1].textFallback;
      expect(textFallback).toContain('TurfHub WhatsApp Assistant');
      expect(textFallback).toContain('STATUS');
    });
  });

  describe('4. Per-Turf / Venue-Scoped LoomiFlow Architecture (1 LoomiFlow Account = 1 Turf)', () => {
    it('should process venue webhook when signed with that venue specific webhookSecret', async () => {
      const payload = { event: 'message.incoming', from: '919876543210', text: 'STATUS' };
      const rawBody = JSON.stringify(payload);
      const signature = crypto
        .createHmac('sha256', 'venue_wh_secret_xyz')
        .update(rawBody)
        .digest('hex');

      const req: any = { rawBody: Buffer.from(rawBody) };
      const res = await controller.handleVenueWebhook('venue_123', payload, signature, req);

      expect(res.success).toBe(true);
      expect(res.venueId).toBe('venue_123');
      expect(processor.processPayload).toHaveBeenCalledWith(
        payload,
        expect.objectContaining({ name: 'Wankhede Arena' }),
      );
    });

    it('should reject venue webhook if signature does not match that venue webhookSecret', async () => {
      const payload = { event: 'message.status', status: 'DELIVERED' };
      const rawBody = JSON.stringify(payload);
      const req: any = { rawBody: Buffer.from(rawBody) };

      await expect(
        controller.handleVenueWebhook('venue_123', payload, 'wrong_venue_signature', req),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should throw 404 NotFoundException if venue does not exist', async () => {
      const payload = { event: 'message.status' };
      const req: any = { rawBody: Buffer.from(JSON.stringify(payload)) };

      await expect(
        controller.handleVenueWebhook('non_existent_venue', payload, 'some_sig', req),
      ).rejects.toThrow();
    });

    it('should dispatch WhatsApp using venue-specific custom credentials in provider', async () => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url: any) => {
        if (String(url).includes('/external/templates')) {
          return {
            ok: true,
            json: async () => ({
              success: true,
              data: [{ name: 'booking_confirmed', language: 'en', status: 'APPROVED', components: [] }],
            }),
          } as any;
        }
        return {
          ok: true,
          json: async () => ({ success: true, messageId: 'lf_custom_123' }),
        } as any;
      });

      const customCreds = {
        apiKey: 'venue_special_key_888',
        apiSecret: 'venue_special_sec_888',
        apiUrl: 'https://venue-wa.example.com',
      };

      const result = await provider.sendWhatsApp(
        '+919876543210',
        {
          templateName: 'booking_confirmed',
          languageCode: 'en',
          components: [],
          textFallback: 'Confirmed!',
        },
        'dedupe_venue_1',
        customCreds,
      );

      expect(result.success).toBe(true);
      expect(fetchSpy).toHaveBeenCalled();
      const postCall = fetchSpy.mock.calls.find(c => String(c[0]).includes('/send-template'));
      expect(postCall).toBeDefined();
      const calledUrl = postCall![0] as string;
      const calledOptions = postCall![1] as any;

      expect(calledUrl).toContain('https://venue-wa.example.com');
      expect(calledOptions.headers['x-api-key']).toBe('venue_special_key_888');
    });

    it('should filter booking match pass specifically for the target venue when player queries via that turf LoomiFlow bot', async () => {
      const sendSpy = vi.spyOn(provider, 'sendWhatsApp').mockResolvedValue({ success: true });

      const venue = {
        _id: 'venue_123',
        name: 'Wankhede Arena',
        contact: '+919876543210',
        whatsappSettings: {
          apiKey: 'venue_bot_key',
          enabled: true,
        },
      };

      await realProcessor.handleIncomingMessage(
        {
          from: '919876543210',
          text: 'PASS',
        },
        venue,
      );

      expect(bookingModel.findOne).toHaveBeenCalledWith(
        expect.objectContaining({
          venueId: 'venue_123',
        }),
      );
      expect(sendSpy).toHaveBeenCalled();
      const textFallback = sendSpy.mock.calls[0]![1].textFallback;
      expect(textFallback).toContain('Wankhede Arena');
      expect(sendSpy.mock.calls[0]![3]).toEqual(
        expect.objectContaining({ apiKey: 'venue_bot_key' }),
      );
    });
  });
});
