import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import { setupTestDb, teardownTestDb } from './test-db.helper';
import { RazorpayWebhookProcessor } from '../src/modules/payments/webhooks/razorpay-webhook.processor';
import { RazorpayWebhookController } from '../src/modules/payments/webhooks/razorpay-webhook.controller';
import { TenantRepository } from '../src/modules/tenants/repositories/tenant.repository';
import { Tenant, TenantSchema } from '../src/modules/tenants/schemas/tenant.schema';
import {
  WebhookEvent,
  WebhookEventSchema,
} from '../src/modules/payments/schemas/webhook-event.schema';
import { RazorpayService } from '../src/modules/payments/razorpay/razorpay.service';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { RazorpayOnboardingStatus, BusinessType } from '@turfhub/shared';
import { BadRequestException } from '@nestjs/common';

describe('Razorpay Webhooks & Lifecycle State Transitions', () => {
  let webhookController: RazorpayWebhookController;
  let webhookProcessor: RazorpayWebhookProcessor;
  let tenantRepo: TenantRepository;
  let tenantModel: mongoose.Model<any>;
  let webhookEventModel: mongoose.Model<any>;
  let razorpayService: RazorpayService;
  let testAccountId: string;
  let testTenantId: string;

  beforeAll(async () => {
    await setupTestDb();
    tenantModel = mongoose.model(Tenant.name, TenantSchema);
    webhookEventModel = mongoose.model(WebhookEvent.name, WebhookEventSchema);
    await webhookEventModel.createIndexes();

    const config = new ConfigService();
    razorpayService = new RazorpayService(config);
    tenantRepo = new TenantRepository(tenantModel as any);
    const eventEmitter = new EventEmitter2();
    const mockModel = {
      findOne: vi.fn(),
      find: vi.fn(),
      create: vi.fn(),
      updateOne: vi.fn(),
      findOneAndUpdate: vi.fn(),
    } as any;
    const mockLedgerService = {
      recordEntry: vi.fn(),
    } as any;

    webhookProcessor = new RazorpayWebhookProcessor(
      tenantRepo,
      eventEmitter,
      mockModel,
      mockModel,
      mockModel,
      mockModel,
      mockLedgerService,
    );
    webhookController = new RazorpayWebhookController(
      razorpayService,
      webhookProcessor,
      webhookEventModel as any,
    );

    testAccountId = `acc_test_${Date.now()}`;
    const created = await tenantModel.create({
      ownerUserId: new mongoose.Types.ObjectId(),
      businessName: 'Webhook Sports Turf',
      businessType: BusinessType.PROPRIETORSHIP,
      slug: `webhook-turf-${Date.now()}`,
      contactPhone: '+919876543210',
      contactEmail: 'webhook@example.com',
      address: { city: 'Chennai', state: 'Tamil Nadu' },
      agreement: {
        version: '1.0',
        acceptedAt: new Date(),
        acceptedByUserId: new mongoose.Types.ObjectId(),
      },
      razorpay: {
        linkedAccountId: testAccountId,
        onboardingStatus: RazorpayOnboardingStatus.UNDER_REVIEW,
      },
    });
    testTenantId = created.id;
  });

  afterAll(async () => {
    await teardownTestDb();
  });

  it('rejects webhook with invalid signature in live/test mode', async () => {
    const liveConfig = {
      get: (k: string) => (k === 'RAZORPAY_MODE' ? 'live' : 'secret_123'),
    } as any;
    const liveService = new RazorpayService(liveConfig);
    const liveController = new RazorpayWebhookController(
      liveService,
      webhookProcessor,
      webhookEventModel as any,
    );

    const mockReq: any = {
      body: { event: 'account.activated' },
      rawBody: JSON.stringify({ event: 'account.activated' }),
    };

    await expect(
      liveController.handleRazorpayWebhook(mockReq, 'invalid_signature'),
    ).rejects.toThrow(BadRequestException);
  });

  it('processes account.activated event and transitions status to ACTIVATED', async () => {
    const payload = {
      id: `evt_act_${Date.now()}`,
      event: 'account.activated',
      account_id: testAccountId,
      contains: ['account'],
      payload: {
        account: {
          entity: {
            id: testAccountId,
            status: 'activated',
          },
        },
      },
      created_at: Math.floor(Date.now() / 1000),
    };

    const mockReq: any = {
      body: payload,
      rawBody: JSON.stringify(payload),
    };

    const res = await webhookController.handleRazorpayWebhook(mockReq, 'mock_sig');
    expect(res.received).toBe(true);

    const updated = await tenantRepo.findById(testTenantId);
    expect(updated?.razorpay.onboardingStatus).toBe(RazorpayOnboardingStatus.ACTIVATED);
    expect(updated?.razorpay.activatedAt).toBeDefined();
  });

  it('deduplicates duplicate webhook event IDs', async () => {
    const duplicateEventId = `evt_dup_${Date.now()}`;
    const payload = {
      id: duplicateEventId,
      event: 'account.under_review',
      account_id: testAccountId,
      contains: ['account'],
      payload: {
        account: {
          entity: { id: testAccountId, status: 'under_review' },
        },
      },
      created_at: Math.floor(Date.now() / 1000),
    };

    const mockReq: any = {
      body: payload,
      rawBody: JSON.stringify(payload),
    };

    // First delivery
    const res1 = await webhookController.handleRazorpayWebhook(mockReq, 'mock_sig');
    expect(res1.received).toBe(true);

    // Duplicate delivery
    const res2 = await webhookController.handleRazorpayWebhook(mockReq, 'mock_sig');
    expect(res2.status).toBe('already_processed');
  });

  it('out-of-order events do not downgrade an already ACTIVATED account', async () => {
    // Current status is ACTIVATED. Receiving under_review or needs_clarification must not downgrade
    const delayedEvent = {
      entity: 'event',
      id: `evt_delayed_${Date.now()}`,
      event: 'account.under_review',
      account_id: testAccountId,
      contains: ['account'],
      payload: {
        account: {
          entity: { id: testAccountId, status: 'under_review' },
        },
      },
      created_at: Math.floor(Date.now() / 1000) - 100, // Older timestamp
    };

    await webhookProcessor.processEvent(delayedEvent);

    const tenant = await tenantRepo.findById(testTenantId);
    // Must REMAIN ACTIVATED
    expect(tenant?.razorpay.onboardingStatus).toBe(RazorpayOnboardingStatus.ACTIVATED);
  });
});
