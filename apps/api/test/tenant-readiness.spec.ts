import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import { setupTestDb, teardownTestDb } from './test-db.helper';
import { TenantReadinessService } from '../src/modules/tenants/services/tenant-readiness.service';
import { Tenant, TenantSchema } from '../src/modules/tenants/schemas/tenant.schema';
import {
  TenantStatus,
  RazorpayOnboardingStatus,
  KycStatus,
  BusinessType,
  KycDocType,
} from '@turfhub/shared';

describe('TenantReadinessService Checklist & canAcceptBookings Rules', () => {
  let readinessService: TenantReadinessService;
  let tenantModel: mongoose.Model<any>;

  beforeAll(async () => {
    await setupTestDb();
    tenantModel = mongoose.model(Tenant.name, TenantSchema);
    readinessService = new TenantReadinessService(tenantModel as any);
  });

  afterAll(async () => {
    await teardownTestDb();
  });

  it('canAcceptBookings returns TRUE when status is not SUSPENDED (central payment collection)', async () => {
    // 1. ACTIVE & ACTIVATED -> TRUE
    const readyTenant = await tenantModel.create({
      ownerUserId: new mongoose.Types.ObjectId(),
      businessName: 'Ready Arena',
      businessType: BusinessType.PRIVATE_LIMITED,
      slug: `ready-${Date.now()}`,
      contactPhone: '+919876543210',
      contactEmail: 'ready@example.com',
      address: { city: 'Bengaluru', state: 'Karnataka' },
      agreement: {
        version: '1.0',
        acceptedAt: new Date(),
        acceptedByUserId: new mongoose.Types.ObjectId(),
      },
      status: TenantStatus.ACTIVE,
      razorpay: { onboardingStatus: RazorpayOnboardingStatus.ACTIVATED },
    });
    expect(await readinessService.canAcceptBookings(readyTenant.id)).toBe(true);

    // 2. ACTIVE & UNDER_REVIEW / NOT_STARTED -> TRUE (central payment collection via platform keys)
    const reviewTenant = await tenantModel.create({
      ownerUserId: new mongoose.Types.ObjectId(),
      businessName: 'Review Arena',
      businessType: BusinessType.PROPRIETORSHIP,
      slug: `review-${Date.now()}`,
      contactPhone: '+919876543210',
      contactEmail: 'review@example.com',
      address: { city: 'Bengaluru', state: 'Karnataka' },
      agreement: {
        version: '1.0',
        acceptedAt: new Date(),
        acceptedByUserId: new mongoose.Types.ObjectId(),
      },
      status: TenantStatus.ACTIVE,
      razorpay: { onboardingStatus: RazorpayOnboardingStatus.UNDER_REVIEW },
    });
    expect(await readinessService.canAcceptBookings(reviewTenant.id)).toBe(true);

    // 3. PENDING -> FALSE (must be approved/active on platform)
    const pendingTenant = await tenantModel.create({
      ownerUserId: new mongoose.Types.ObjectId(),
      businessName: 'Pending Arena',
      businessType: BusinessType.PROPRIETORSHIP,
      slug: `pending-${Date.now()}`,
      contactPhone: '+919876543210',
      contactEmail: 'pending@example.com',
      address: { city: 'Bengaluru', state: 'Karnataka' },
      agreement: {
        version: '1.0',
        acceptedAt: new Date(),
        acceptedByUserId: new mongoose.Types.ObjectId(),
      },
      status: TenantStatus.PENDING,
      razorpay: { onboardingStatus: RazorpayOnboardingStatus.ACTIVATED },
    });
    expect(await readinessService.canAcceptBookings(pendingTenant.id)).toBe(false);

    // 4. SUSPENDED & ACTIVATED -> FALSE
    const suspendedTenant = await tenantModel.create({
      ownerUserId: new mongoose.Types.ObjectId(),
      businessName: 'Suspended Arena',
      businessType: BusinessType.PROPRIETORSHIP,
      slug: `suspended-${Date.now()}`,
      contactPhone: '+919876543210',
      contactEmail: 'suspended@example.com',
      address: { city: 'Bengaluru', state: 'Karnataka' },
      agreement: {
        version: '1.0',
        acceptedAt: new Date(),
        acceptedByUserId: new mongoose.Types.ObjectId(),
      },
      status: TenantStatus.SUSPENDED,
      razorpay: { onboardingStatus: RazorpayOnboardingStatus.ACTIVATED },
    });
    expect(await readinessService.canAcceptBookings(suspendedTenant.id)).toBe(false);
  });

  it('generates accurate step-by-step onboarding checklist', async () => {
    const tenant = await tenantModel.create({
      ownerUserId: new mongoose.Types.ObjectId(),
      businessName: 'Checklist Arena',
      businessType: BusinessType.PROPRIETORSHIP,
      slug: `checklist-${Date.now()}`,
      contactPhone: '+919876543210',
      contactEmail: 'checklist@example.com',
      address: { city: 'Kochi', state: 'Kerala' },
      agreement: {
        version: '1.0',
        acceptedAt: new Date(),
        acceptedByUserId: new mongoose.Types.ObjectId(),
      },
      status: TenantStatus.PENDING,
      kyc: {
        status: KycStatus.PENDING,
        panLast4: '1234',
        bankAccountLast4: '5678',
        documents: [
          { type: KycDocType.PAN_CARD, s3Key: 'key1' },
          { type: KycDocType.CANCELLED_CHEQUE, s3Key: 'key2' },
          { type: KycDocType.ID_PROOF, s3Key: 'key3' },
        ],
      },
      razorpay: {
        linkedAccountId: `acc_${Date.now()}_${Math.floor(Math.random() * 10000)}`,
        onboardingStatus: RazorpayOnboardingStatus.UNDER_REVIEW,
      },
    });

    const checklist = await readinessService.getOnboardingChecklist(tenant.id);
    expect(checklist.canGoLive).toBe(false);

    const stepMap = new Map(checklist.steps.map(s => [s.key, s.done]));
    expect(stepMap.get('business_profile')).toBe(true);
    expect(stepMap.get('kyc_documents')).toBe(true);
    expect(stepMap.get('kyc_submission')).toBe(true);
    expect(stepMap.get('razorpay_linked_account')).toBe(true);
    expect(stepMap.get('razorpay_activation')).toBe(false); // under_review
    expect(stepMap.get('admin_approval')).toBe(false); // PENDING
  });
});
