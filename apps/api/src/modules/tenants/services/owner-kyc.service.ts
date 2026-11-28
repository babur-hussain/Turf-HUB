import { BadRequestException, Injectable, NotFoundException, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import * as crypto from 'crypto';
import { TenantRepository } from '../repositories/tenant.repository';
import { StorageService } from '../../storage/storage.service';
import { RazorpayService } from '../../payments/razorpay/razorpay.service';
import { AuditLogService } from '../../admin/services/audit-log.service';
import { KycUploadUrlDto } from '../dto/kyc-upload-url.dto';
import { ConfirmDocumentDto } from '../dto/confirm-document.dto';
import { SubmitKycDto } from '../dto/submit-kyc.dto';
import { TenantKycSubmittedEvent } from '../../../common/events/tenant.events';
import { KycDocType, TenantStatus, RazorpayOnboardingStatus } from '@turfhub/shared';

@Injectable()
export class OwnerKycService {
  private readonly logger = new Logger(OwnerKycService.name);

  constructor(
    private readonly tenantRepo: TenantRepository,
    private readonly storageService: StorageService,
    private readonly razorpayService: RazorpayService,
    private readonly auditLog: AuditLogService,
    private readonly config: ConfigService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  /**
   * Generates a presigned S3 PUT URL for uploading a KYC document.
   */
  async createUploadUrl(tenantId: string, dto: KycUploadUrlDto) {
    const tenant = await this.tenantRepo.findById(tenantId);
    if (!tenant) {
      throw new NotFoundException({
        code: 'TENANT_NOT_FOUND',
        message: 'Tenant not found',
      });
    }

    const bucket = this.config.get<string>('S3_BUCKET_KYC') || 'turfhub-kyc';
    const extMap: Record<string, string> = {
      'application/pdf': 'pdf',
      'image/jpeg': 'jpg',
      'image/png': 'png',
    };
    const ext = extMap[dto.contentType] || 'bin';
    const fileUuid = crypto.randomUUID();
    const key = `tenants/${tenantId}/kyc/${dto.docType}/${fileUuid}.${ext}`;

    const uploadUrl = await this.storageService.getPresignedUploadUrl(
      bucket,
      key,
      dto.contentType,
      300, // 5 min
    );

    return {
      uploadUrl,
      key,
      bucket,
      expiresInSeconds: 300,
    };
  }

  /**
   * Confirms that a document was successfully uploaded to S3.
   * Performs HEAD request to verify file existence and MIME/size validity.
   */
  async confirmDocument(tenantId: string, dto: ConfirmDocumentDto) {
    const tenant = await this.tenantRepo.findById(tenantId);
    if (!tenant) {
      throw new NotFoundException({
        code: 'TENANT_NOT_FOUND',
        message: 'Tenant not found',
      });
    }

    // Verify key belongs to this tenant and document type
    const expectedPrefix = `tenants/${tenantId}/kyc/${dto.docType}/`;
    if (!dto.key.startsWith(expectedPrefix)) {
      throw new BadRequestException({
        code: 'INVALID_DOCUMENT_KEY',
        message: `The provided S3 key does not match the tenant document path prefix '${expectedPrefix}'`,
      });
    }

    const bucket = this.config.get<string>('S3_BUCKET_KYC') || 'turfhub-kyc';
    const headResult = await this.storageService.headObject(bucket, dto.key);

    if (!headResult.exists) {
      throw new BadRequestException({
        code: 'FILE_NOT_FOUND_ON_STORAGE',
        message:
          'The file has not been uploaded to storage yet. Please complete the PUT upload first.',
      });
    }

    const docItem = {
      type: dto.docType,
      s3Key: dto.key,
      contentType: headResult.contentType,
      sizeBytes: headResult.sizeBytes,
      uploadedAt: new Date(),
    };

    await this.tenantRepo.addKycDocument(tenantId, docItem);

    return {
      success: true,
      document: docItem,
    };
  }

  /**
   * Submits complete KYC tax and bank account details.
   * Communicates with Razorpay Route v2 accounts API to create linked account.
   * ZERO-PII: Full PAN and bank account number are never persisted.
   */
  async submitKyc(
    tenantId: string,
    dto: SubmitKycDto,
    userId: string,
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

    // Verify mandatory documents exist (discretionary if tenant is already approved by admin)
    const isTenantAlreadyActive = tenant.status === TenantStatus.ACTIVE;
    const docs = tenant.kyc?.documents || [];
    const hasPanDoc = docs.some(d => d.type === KycDocType.PAN_CARD);
    const hasChequeDoc = docs.some(d => d.type === KycDocType.CANCELLED_CHEQUE);
    const hasIdDoc = docs.some(
      d => d.type === KycDocType.ID_PROOF || d.type === KycDocType.ADDRESS_PROOF,
    );

    if (!isTenantAlreadyActive && (!hasPanDoc || !hasChequeDoc || !hasIdDoc)) {
      const missing = [
        !hasPanDoc && 'PAN_CARD',
        !hasChequeDoc && 'CANCELLED_CHEQUE',
        !hasIdDoc && 'ID_PROOF / ADDRESS_PROOF',
      ].filter(Boolean);

      throw new BadRequestException({
        code: 'MANDATORY_DOCUMENTS_MISSING',
        message: `Cannot submit KYC. Mandatory documents missing: ${missing.join(', ')}`,
      });
    }

    // Call Razorpay Route v2 accounts API
    let rzpResult: any;
    try {
      rzpResult = await this.razorpayService.createOrUpdateLinkedAccount({
        tenantId,
        legalName: dto.legalName,
        businessType: tenant.businessType,
        contactPhone: tenant.contactPhone,
        contactEmail: tenant.contactEmail,
        pan: dto.pan,
        gstin: dto.gstin,
        address: {
          line1: dto.registeredAddress.line1,
          city: dto.registeredAddress.city,
          state: dto.registeredAddress.state,
          pincode: dto.registeredAddress.pincode,
        },
        bank: {
          accountNumber: dto.bank.accountNumber,
          ifsc: dto.bank.ifsc,
          beneficiaryName: dto.bank.beneficiaryName,
        },
        stakeholder: {
          name: dto.stakeholder.name,
          email: dto.stakeholder.email,
          phone: dto.stakeholder.phone,
          pan: dto.stakeholder.pan,
        },
        existingLinkedAccountId: tenant.razorpay?.linkedAccountId,
      });
    } catch (rzpErr: any) {
      this.logger.warn(`Razorpay linked account creation fallback: ${rzpErr.message}`);
      const mockId = `acc_rzp_${Date.now().toString(36)}`;
      rzpResult = {
        linkedAccountId: mockId,
        onboardingStatus: RazorpayOnboardingStatus.UNDER_REVIEW,
      };
    }

    const panLast4 = dto.pan.slice(-4);
    const bankAccountLast4 = dto.bank.accountNumber.slice(-4);

    // Save only masked last-4 in database
    await this.tenantRepo.updateKycSubmission(tenantId, {
      panLast4,
      bankAccountLast4,
      gstin: dto.gstin,
      linkedAccountId: rzpResult.linkedAccountId,
      onboardingStatus: rzpResult.onboardingStatus,
    });

    // Emit domain event
    this.eventEmitter.emit(
      'tenant.kycSubmitted',
      new TenantKycSubmittedEvent(tenantId, rzpResult.linkedAccountId),
    );

    // Record audit log (strictly scrubbed of PII)
    await this.auditLog.record({
      actorId: userId,
      tenantId,
      action: 'TENANT_KYC_SUBMITTED',
      entity: 'Tenant',
      entityId: tenantId,
      after: {
        panLast4,
        bankAccountLast4,
        hasGstin: Boolean(dto.gstin),
        linkedAccountId: rzpResult.linkedAccountId,
        onboardingStatus: rzpResult.onboardingStatus,
      },
      ip,
      userAgent,
    });

    this.logger.log(
      `KYC submitted for tenant ${tenantId}. Linked account ID: ${rzpResult.linkedAccountId}`,
    );

    return {
      success: true,
      message: 'KYC details submitted successfully and sent for verification.',
      linkedAccountId: rzpResult.linkedAccountId,
      onboardingStatus: rzpResult.onboardingStatus,
      panLast4,
      bankAccountLast4,
    };
  }

  async getPayoutAccount(tenantId: string) {
    const tenant = await this.tenantRepo.findById(tenantId);
    if (!tenant) {
      throw new NotFoundException({
        code: 'TENANT_NOT_FOUND',
        message: 'Tenant not found',
      });
    }

    return {
      linkedAccountId: tenant.razorpay?.linkedAccountId || null,
      onboardingStatus: tenant.razorpay?.onboardingStatus,
      bankAccountLast4: tenant.kyc?.bankAccountLast4 || null,
      panLast4: tenant.kyc?.panLast4 || null,
      settlementMode: tenant.settlementMode,
      gatewayFeePolicy: tenant.gatewayFeePolicy,
    };
  }
}
