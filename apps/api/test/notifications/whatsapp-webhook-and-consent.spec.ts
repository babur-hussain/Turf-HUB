import { describe, it, expect, beforeEach, vi } from 'vitest';
import * as crypto from 'crypto';
import { WhatsAppWebhookController } from '../../src/modules/notifications/webhooks/whatsapp-webhook.controller';
import { WhatsAppWebhookProcessor } from '../../src/modules/notifications/webhooks/whatsapp-webhook.processor';
import { ForbiddenException } from '@nestjs/common';
import { DeliveryStatus } from '@turfhub/shared';

describe('WhatsApp Webhook Handshake, Signature & Consent Processor', () => {
  const APP_SECRET = 'meta_test_secret_key_123';
  const VERIFY_TOKEN = 'turfhub_verify_token_secure_456';

  let configService: any;
  let processor: any;
  let controller: WhatsAppWebhookController;

  let deliveryModel: any;
  let userModel: any;
  let templateModel: any;
  let consumerService: any;
  let alertService: any;
  let realProcessor: WhatsAppWebhookProcessor;

  beforeEach(() => {
    configService = {
      get: vi.fn((key: string) => {
        if (key === 'WA_VERIFY_TOKEN') return VERIFY_TOKEN;
        if (key === 'WA_APP_SECRET') return APP_SECRET;
        return null;
      }),
    };

    processor = {
      processPayload: vi.fn().mockResolvedValue({ processed: true }),
    };

    controller = new WhatsAppWebhookController(configService, processor);

    // Also instantiate real processor to test webhook parsing & consent
    deliveryModel = {
      findOne: vi.fn(),
      updateOne: vi.fn().mockResolvedValue({ modifiedCount: 1 }),
    };
    userModel = {
      findOne: vi.fn(),
      findOneAndUpdate: vi.fn().mockResolvedValue({ _id: '507f1f77bcf86cd799439011' }),
      updateOne: vi.fn().mockResolvedValue({ modifiedCount: 1 }),
    };
    templateModel = {
      updateOne: vi.fn().mockResolvedValue({ modifiedCount: 1 }),
    };
    consumerService = {
      triggerSmsFallback: vi.fn().mockResolvedValue(true),
    };
    alertService = {
      triggerAdminAlert: vi.fn().mockResolvedValue({ sent: true }),
    };

    realProcessor = new WhatsAppWebhookProcessor(
      deliveryModel,
      userModel,
      templateModel,
      consumerService,
      alertService,
    );
  });

  describe('GET Webhook Handshake', () => {
    it('should return challenge on valid mode and verify_token', () => {
      const challenge = '1158201444';
      const result = controller.verifyWebhook('subscribe', VERIFY_TOKEN, challenge);
      expect(result).toBe(challenge);
    });

    it('should throw ForbiddenException on invalid verify_token', () => {
      expect(() => {
        controller.verifyWebhook('subscribe', 'wrong_token', '12345');
      }).toThrow(ForbiddenException);
    });
  });

  describe('POST Webhook Signature Verification', () => {
    it('should pass signature check with valid X-Hub-Signature-256 header and invoke processor', async () => {
      const body = {
        object: 'whatsapp_business_account',
        entry: [],
      };
      const rawPayload = Buffer.from(JSON.stringify(body), 'utf8');
      const hmac = crypto.createHmac('sha256', APP_SECRET).update(rawPayload).digest('hex');
      const signature = `sha256=${hmac}`;

      const req: any = { rawBody: rawPayload };
      const res = await controller.handleWebhook(body, signature, req);

      expect(res).toBe('EVENT_RECEIVED');
      expect(processor.processPayload).toHaveBeenCalledWith(body);
    });

    it('should throw ForbiddenException if signature is invalid or tampered', async () => {
      const body = { object: 'whatsapp_business_account', entry: [] };
      const rawPayload = Buffer.from(JSON.stringify(body), 'utf8');
      const req: any = { rawBody: rawPayload };

      await expect(controller.handleWebhook(body, 'sha256=invalid_hash', req)).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('should throw ForbiddenException if signature header is missing', async () => {
      const body = { object: 'whatsapp_business_account', entry: [] };
      const rawPayload = Buffer.from(JSON.stringify(body), 'utf8');
      const req: any = { rawBody: rawPayload };

      await expect(controller.handleWebhook(body, undefined, req)).rejects.toThrow(
        ForbiddenException,
      );
    });
  });

  describe('Webhook Processor: Status Updates & STOP/START Consent', () => {
    it('should update delivery status to DELIVERED when receiving message status delivered', async () => {
      const payload = {
        object: 'whatsapp_business_account',
        entry: [
          {
            changes: [
              {
                field: 'messages',
                value: {
                  statuses: [
                    {
                      id: 'wamid.HBgL12345',
                      status: 'delivered',
                      timestamp: '1732360000',
                      recipient_id: '919876543210',
                    },
                  ],
                },
              },
            ],
          },
        ],
      };

      const mockDelivery = {
        status: DeliveryStatus.SENT,
        save: vi.fn().mockResolvedValue(true),
      };
      deliveryModel.findOne.mockResolvedValue(mockDelivery);

      await realProcessor.processPayload(payload);

      expect(deliveryModel.findOne).toHaveBeenCalledWith({ providerMessageId: 'wamid.HBgL12345' });
      expect(mockDelivery.status).toBe(DeliveryStatus.DELIVERED);
      expect(mockDelivery.save).toHaveBeenCalled();
    });

    it('should revoke user WhatsApp consent when inbound message is STOP', async () => {
      const payload = {
        object: 'whatsapp_business_account',
        entry: [
          {
            changes: [
              {
                field: 'messages',
                value: {
                  messages: [
                    {
                      from: '919876543210',
                      id: 'wamid.msg1',
                      timestamp: '1732360000',
                      type: 'text',
                      text: { body: 'STOP' },
                    },
                  ],
                },
              },
            ],
          },
        ],
      };

      await realProcessor.processPayload(payload);

      expect(userModel.findOneAndUpdate).toHaveBeenCalledWith(
        { phone: '+919876543210' },
        expect.objectContaining({
          $set: expect.objectContaining({
            'whatsappConsent.granted': false,
          }),
        }),
        { new: true },
      );
    });

    it('should restore user WhatsApp consent when inbound message is START', async () => {
      const payload = {
        object: 'whatsapp_business_account',
        entry: [
          {
            changes: [
              {
                field: 'messages',
                value: {
                  messages: [
                    {
                      from: '919876543210',
                      id: 'wamid.msg2',
                      timestamp: '1732360000',
                      type: 'text',
                      text: { body: 'START' },
                    },
                  ],
                },
              },
            ],
          },
        ],
      };

      await realProcessor.processPayload(payload);

      expect(userModel.findOneAndUpdate).toHaveBeenCalledWith(
        { phone: '+919876543210' },
        expect.objectContaining({
          $set: expect.objectContaining({
            'whatsappConsent.granted': true,
          }),
        }),
        { new: true },
      );
    });

    it('should support Hindi STOP variant (रूकें / बंद)', async () => {
      const payload = {
        object: 'whatsapp_business_account',
        entry: [
          {
            changes: [
              {
                field: 'messages',
                value: {
                  messages: [
                    {
                      from: '919876543210',
                      id: 'wamid.msg3',
                      timestamp: '1732360000',
                      type: 'text',
                      text: { body: 'रूकें' },
                    },
                  ],
                },
              },
            ],
          },
        ],
      };

      await realProcessor.processPayload(payload);

      expect(userModel.findOneAndUpdate).toHaveBeenCalledWith(
        { phone: '+919876543210' },
        expect.objectContaining({
          $set: expect.objectContaining({
            'whatsappConsent.granted': false,
          }),
        }),
        { new: true },
      );
    });
  });
});
