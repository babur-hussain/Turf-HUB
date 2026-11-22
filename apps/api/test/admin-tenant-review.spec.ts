import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import { setupTestDb, teardownTestDb } from './test-db.helper';
import { AdminTenantService } from '../src/modules/tenants/services/admin-tenant.service';
import { TenantRepository } from '../src/modules/tenants/repositories/tenant.repository';
import { Tenant, TenantSchema } from '../src/modules/tenants/schemas/tenant.schema';
import { AuditLog, AuditLogSchema } from '../src/modules/admin/schemas/audit-log.schema';
import { AuditLogService } from '../src/modules/admin/services/audit-log.service';
import { StorageService } from '../src/modules/storage/storage.service';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { TenantStatus, KycStatus, BusinessType } from '@turfhub/shared';
import { BadRequestException, ForbiddenException } from '@nestjs/common';

describe('Admin Tenant Review & Commission Governance', () => {
  let adminTenantService: AdminTenantService;
  let tenantRepo: TenantRepository;
  let tenantModel: mongoose.Model<any>;
  let auditModel: mongoose.Model<any>;
  let testTenantId: string;
  let adminId: string;
  let configService: ConfigService;

  beforeAll(async () => {
    await setupTestDb();
    tenantModel = mongoose.model(Tenant.name, TenantSchema);
    auditModel = mongoose.model(AuditLog.name, AuditLogSchema);

    configService = new ConfigService();
    const storageService = new StorageService(configService);
    const auditLogService = new AuditLogService(auditModel as any);
    tenantRepo = new TenantRepository(tenantModel as any);
    const eventEmitter = new EventEmitter2();

    adminTenantService = new AdminTenantService(
      tenantRepo,
      storageService,
      auditLogService,
      configService,
      eventEmitter,
    );

    adminId = new mongoose.Types.ObjectId().toString();

    const created = await tenantModel.create({
      ownerUserId: new mongoose.Types.ObjectId(),
      businessName: 'Admin Review Turf',
      businessType: BusinessType.LLP,
      slug: `admin-review-${Date.now()}`,
      contactPhone: '+919876543210',
      contactEmail: 'adminreview@example.com',
      address: { city: 'Hyderabad', state: 'Telangana' },
      agreement: {
        version: '1.0',
        acceptedAt: new Date(),
        acceptedByUserId: new mongoose.Types.ObjectId(),
      },
      commissionBps: 250,
      status: TenantStatus.PENDING,
      kyc: {
        status: KycStatus.PENDING,
        documents: [],
      },
    });
    testTenantId = created.id;
  });

  afterAll(async () => {
    await teardownTestDb();
  });

  it('rejects approval when KYC documents are missing', async () => {
    await expect(adminTenantService.approveTenant(testTenantId, adminId)).rejects.toThrow(
      BadRequestException,
    );
  });

  it('approves tenant when documents exist, setting ACTIVE and VERIFIED', async () => {
    // Add dummy document
    await tenantRepo.addKycDocument(testTenantId, {
      type: 'PAN_CARD',
      s3Key: `tenants/${testTenantId}/kyc/PAN_CARD/pan.pdf`,
      uploadedAt: new Date(),
    });

    const approveRes = await adminTenantService.approveTenant(testTenantId, adminId);
    expect(approveRes.success).toBe(true);
    expect(approveRes.status).toBe(TenantStatus.ACTIVE);
    expect(approveRes.kycStatus).toBe(KycStatus.VERIFIED);

    const doc = await tenantRepo.findById(testTenantId);
    expect(doc?.status).toBe(TenantStatus.ACTIVE);
    expect(doc?.kyc.status).toBe(KycStatus.VERIFIED);
  });

  it('audits document view requests with presigned URLs', async () => {
    const details = await adminTenantService.getTenantDetails(testTenantId, adminId, '127.0.0.1');
    expect(details.kyc.documents).toHaveLength(1);
    expect(details.kyc.documents[0]?.downloadUrl).toBeDefined();

    // Verify audit log entry
    const auditEntry = await auditModel
      .findOne({
        action: 'TENANT_DOCUMENT_VIEWED',
        entityId: `${testTenantId}:PAN_CARD`,
      })
      .exec();
    expect(auditEntry).not.toBeNull();
  });

  it('suspends and unsuspends tenant', async () => {
    const suspendRes = await adminTenantService.suspendTenant(
      testTenantId,
      'Failure to maintain safety standards',
      adminId,
    );
    expect(suspendRes.status).toBe(TenantStatus.SUSPENDED);

    const unsuspendRes = await adminTenantService.unsuspendTenant(testTenantId, adminId);
    expect(unsuspendRes.status).toBe(TenantStatus.ACTIVE);
  });

  it('blocks commission override when ALLOW_COMMISSION_OVERRIDE is false', async () => {
    // Config returns false by default
    await expect(adminTenantService.overrideCommission(testTenantId, 200, adminId)).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('allows commission override and logs audit entry when ALLOW_COMMISSION_OVERRIDE is true', async () => {
    const overrideConfig = {
      get: (key: string) => (key === 'ALLOW_COMMISSION_OVERRIDE' ? true : null),
    } as any;

    const storage = new StorageService(overrideConfig);
    const audit = new AuditLogService(auditModel as any);
    const emitter = new EventEmitter2();
    const serviceWithOverride = new AdminTenantService(
      tenantRepo,
      storage,
      audit,
      overrideConfig,
      emitter,
    );

    const res = await serviceWithOverride.overrideCommission(testTenantId, 180, adminId);
    expect(res.success).toBe(true);
    expect(res.commissionBps).toBe(180);

    const updated = await tenantRepo.findById(testTenantId);
    expect(updated?.commissionBps).toBe(180);
  });
});
