import { ForbiddenException, Injectable, NotFoundException, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { TenantRepository } from '../repositories/tenant.repository';
import { StorageService } from '../../storage/storage.service';
import { AuditLogService } from '../../admin/services/audit-log.service';
import { AdminTenantQueryDto } from '../dto/admin-tenant-query.dto';
import {
  TenantApprovedEvent,
  TenantRejectedEvent,
  TenantSuspendedEvent,
} from '../../../common/events/tenant.events';
import { TenantStatus, KycStatus } from '@turfhub/shared';

@Injectable()
export class AdminTenantService {
  private readonly logger = new Logger(AdminTenantService.name);

  constructor(
    private readonly tenantRepo: TenantRepository,
    private readonly storageService: StorageService,
    private readonly auditLog: AuditLogService,
    private readonly config: ConfigService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  async listTenants(query: AdminTenantQueryDto) {
    const { items, total } = await this.tenantRepo.findAllPaginated(query);
    return {
      items: items.map(t => ({
        id: t.id.toString(),
        businessName: t.businessName,
        businessType: t.businessType,
        slug: t.slug,
        contactPhone: t.contactPhone,
        contactEmail: t.contactEmail,
        city: t.address?.city,
        state: t.address?.state,
        status: t.status,
        kycStatus: t.kyc?.status,
        razorpayStatus: t.razorpay?.onboardingStatus,
        commissionBps: t.commissionBps,
        createdAt: t.createdAt,
      })),
      total,
      page: query.page,
      limit: query.limit,
      totalPages: Math.ceil(total / query.limit),
    };
  }

  /**
   * Retrieves full tenant record with 5-minute presigned GET URLs for all KYC documents.
   * Every document view writes an immutable audit log entry.
   */
  async getTenantDetails(tenantId: string, adminId: string, ip?: string, userAgent?: string) {
    const tenant = await this.tenantRepo.findById(tenantId);
    if (!tenant) {
      throw new NotFoundException({
        code: 'TENANT_NOT_FOUND',
        message: 'Tenant not found',
      });
    }

    const bucket = this.config.get<string>('S3_BUCKET_KYC') || 'turfhub';
    const documentsWithUrls = await Promise.all(
      (tenant.kyc?.documents || []).map(async doc => {
        const downloadUrl = await this.storageService.getPresignedDownloadUrl(
          bucket,
          doc.s3Key,
          300, // 5 min
        );

        // Audit log document view
        await this.auditLog.record({
          actorId: adminId,
          tenantId: tenant.id,
          action: 'TENANT_DOCUMENT_VIEWED',
          entity: 'KycDocument',
          entityId: `${tenantId}:${doc.type}`,
          after: { docType: doc.type, s3Key: doc.s3Key },
          ip,
          userAgent,
        });

        return {
          type: doc.type,
          s3Key: doc.s3Key,
          contentType: doc.contentType,
          sizeBytes: doc.sizeBytes,
          uploadedAt: doc.uploadedAt,
          downloadUrl,
        };
      }),
    );

    return {
      id: tenant.id.toString(),
      ownerUserId: tenant.ownerUserId.toString(),
      businessName: tenant.businessName,
      businessType: tenant.businessType,
      slug: tenant.slug,
      contactPhone: tenant.contactPhone,
      contactEmail: tenant.contactEmail,
      address: tenant.address,
      agreement: tenant.agreement,
      kyc: {
        status: tenant.kyc?.status,
        panLast4: tenant.kyc?.panLast4,
        gstin: tenant.kyc?.gstin,
        bankAccountLast4: tenant.kyc?.bankAccountLast4,
        rejectionReason: tenant.kyc?.rejectionReason,
        documents: documentsWithUrls,
      },
      razorpay: tenant.razorpay,
      commissionBps: tenant.commissionBps,
      gatewayFeePolicy: tenant.gatewayFeePolicy,
      settlementMode: tenant.settlementMode,
      status: tenant.status,
      createdAt: tenant.createdAt,
    };
  }

  /**
   * Approves tenant. Admin can approve directly with or without uploaded KYC documents.
   */
  async approveTenant(tenantId: string, adminId: string, ip?: string, userAgent?: string) {
    const tenant = await this.tenantRepo.findById(tenantId);
    if (!tenant) {
      throw new NotFoundException({
        code: 'TENANT_NOT_FOUND',
        message: 'Tenant not found',
      });
    }

    const previousStatus = tenant.status;
    const hasDocs = Boolean(tenant.kyc?.documents && tenant.kyc.documents.length > 0);
    await this.tenantRepo.updateStatus(tenantId, TenantStatus.ACTIVE);

    this.eventEmitter.emit('tenant.approved', new TenantApprovedEvent(tenantId, adminId));

    await this.auditLog.record({
      actorId: adminId,
      tenantId,
      action: 'TENANT_APPROVED',
      entity: 'Tenant',
      entityId: tenantId,
      before: { status: previousStatus, kycStatus: tenant.kyc?.status },
      after: {
        status: TenantStatus.ACTIVE,
        kycStatus: KycStatus.VERIFIED,
        adminDiscretionaryKycApproval: !hasDocs,
      },
      ip,
      userAgent,
    });

    this.logger.log(`Tenant ${tenantId} approved by admin ${adminId} (hasDocs=${hasDocs})`);

    return {
      success: true,
      message: `Tenant ${tenant.businessName} has been approved and is now active.`,
      status: TenantStatus.ACTIVE,
      kycStatus: KycStatus.VERIFIED,
    };
  }

  /**
   * Rejects tenant KYC with a reason shown to the owner.
   */
  async rejectTenant(
    tenantId: string,
    reason: string,
    adminId: string,
    ip?: string,
    userAgent?: string,
  ) {
    const tenant = await this.tenantRepo.findById(tenantId);
    if (!tenant) {
      throw new NotFoundException({
        code: 'TENANT_NOT_FOUND',
        message: 'Tenant not found',
      });
    }

    await this.tenantRepo.rejectKyc(tenantId, reason);

    this.eventEmitter.emit('tenant.rejected', new TenantRejectedEvent(tenantId, reason, adminId));

    await this.auditLog.record({
      actorId: adminId,
      tenantId,
      action: 'TENANT_REJECTED',
      entity: 'Tenant',
      entityId: tenantId,
      after: { kycStatus: KycStatus.REJECTED, rejectionReason: reason },
      ip,
      userAgent,
    });

    this.logger.log(`Tenant ${tenantId} rejected by admin ${adminId}. Reason: ${reason}`);

    return {
      success: true,
      message: `Tenant KYC has been rejected. Reason logged for owner.`,
      kycStatus: KycStatus.REJECTED,
      rejectionReason: reason,
    };
  }

  /**
   * Suspends a tenant (emits event to pause venues).
   */
  async suspendTenant(
    tenantId: string,
    reason: string,
    adminId: string,
    ip?: string,
    userAgent?: string,
  ) {
    const tenant = await this.tenantRepo.findById(tenantId);
    if (!tenant) {
      throw new NotFoundException({
        code: 'TENANT_NOT_FOUND',
        message: 'Tenant not found',
      });
    }

    const previousStatus = tenant.status;
    await this.tenantRepo.updateStatus(tenantId, TenantStatus.SUSPENDED, reason);

    this.eventEmitter.emit('tenant.suspended', new TenantSuspendedEvent(tenantId, reason, adminId));

    await this.auditLog.record({
      actorId: adminId,
      tenantId,
      action: 'TENANT_SUSPENDED',
      entity: 'Tenant',
      entityId: tenantId,
      before: { status: previousStatus },
      after: { status: TenantStatus.SUSPENDED, reason },
      ip,
      userAgent,
    });

    this.logger.log(`Tenant ${tenantId} suspended by admin ${adminId}. Reason: ${reason}`);

    return {
      success: true,
      message: `Tenant has been suspended. All venues will be paused.`,
      status: TenantStatus.SUSPENDED,
    };
  }

  /**
   * Unsuspends a tenant.
   */
  async unsuspendTenant(tenantId: string, adminId: string, ip?: string, userAgent?: string) {
    const tenant = await this.tenantRepo.findById(tenantId);
    if (!tenant) {
      throw new NotFoundException({
        code: 'TENANT_NOT_FOUND',
        message: 'Tenant not found',
      });
    }

    const previousStatus = tenant.status;
    await this.tenantRepo.updateStatus(tenantId, TenantStatus.ACTIVE);

    await this.auditLog.record({
      actorId: adminId,
      tenantId,
      action: 'TENANT_UNSUSPENDED',
      entity: 'Tenant',
      entityId: tenantId,
      before: { status: previousStatus },
      after: { status: TenantStatus.ACTIVE },
      ip,
      userAgent,
    });

    this.logger.log(`Tenant ${tenantId} unsuspended by admin ${adminId}`);

    return {
      success: true,
      message: `Tenant restored to active status.`,
      status: TenantStatus.ACTIVE,
    };
  }

  /**
   * Overrides tenant commission. Only allowed when ALLOW_COMMISSION_OVERRIDE=true.
   */
  async overrideCommission(
    tenantId: string,
    commissionBps: number,
    adminId: string,
    ip?: string,
    userAgent?: string,
  ) {
    const isOverrideAllowed = this.config.get<boolean>('ALLOW_COMMISSION_OVERRIDE');
    if (!isOverrideAllowed) {
      throw new ForbiddenException({
        code: 'COMMISSION_OVERRIDE_DISABLED',
        message:
          'Commission override is disabled by platform policy (ALLOW_COMMISSION_OVERRIDE=false)',
      });
    }

    const tenant = await this.tenantRepo.findById(tenantId);
    if (!tenant) {
      throw new NotFoundException({
        code: 'TENANT_NOT_FOUND',
        message: 'Tenant not found',
      });
    }

    const previousBps = tenant.commissionBps;
    await this.tenantRepo.updateCommission(tenantId, commissionBps);

    await this.auditLog.record({
      actorId: adminId,
      tenantId,
      action: 'TENANT_COMMISSION_OVERRIDDEN',
      entity: 'Tenant',
      entityId: tenantId,
      before: { commissionBps: previousBps },
      after: { commissionBps },
      ip,
      userAgent,
    });

    this.logger.log(
      `Tenant ${tenantId} commission updated from ${previousBps} to ${commissionBps} bps by admin ${adminId}`,
    );

    return {
      success: true,
      message: `Platform commission updated to ${commissionBps} basis points (${(commissionBps / 100).toFixed(2)}%). Applies to future bookings.`,
      commissionBps,
    };
  }

  async updateFeatures(
    tenantId: string,
    features: { scoring?: boolean },
    adminId: string,
    ip?: string,
    userAgent?: string,
  ) {
    const tenant = await this.tenantRepo.findById(tenantId);
    if (!tenant) {
      throw new NotFoundException({
        code: 'TENANT_NOT_FOUND',
        message: 'Tenant not found',
      });
    }

    const beforeFeatures = tenant.features || { scoring: true };
    const updated = await this.tenantRepo.updateFeatures(tenantId, features);

    await this.auditLog.record({
      actorId: adminId,
      tenantId,
      action: 'TENANT_FEATURES_UPDATED',
      entity: 'Tenant',
      entityId: tenantId,
      before: { features: beforeFeatures },
      after: { features: updated?.features },
      ip,
      userAgent,
    });

    return {
      success: true,
      features: updated?.features || { scoring: true },
    };
  }
}
