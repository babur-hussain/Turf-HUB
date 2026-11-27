import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Tenant, TenantDocument } from '../schemas/tenant.schema';
import { TenantStatus, RazorpayOnboardingStatus, KycStatus, KycDocType } from '@turfhub/shared';

export interface ChecklistStep {
  key: string;
  title: string;
  done: boolean;
  reason: string;
}

export interface OnboardingChecklist {
  tenantId: string;
  businessName: string;
  canGoLive: boolean;
  status: TenantStatus;
  kycStatus: KycStatus;
  razorpayStatus: RazorpayOnboardingStatus;
  steps: ChecklistStep[];
}

@Injectable()
export class TenantReadinessService {
  constructor(
    @InjectModel(Tenant.name)
    private readonly tenantModel: Model<TenantDocument>,
  ) {}

  /**
   * Deterministic check: A tenant can ONLY accept bookings when ACTIVE and ACTIVATED by Razorpay Route.
   */
  async canAcceptBookings(tenantId: string): Promise<boolean> {
    const tenant = await this.tenantModel.findById(tenantId).exec();
    if (!tenant) return false;

    // In development environment, allow active tenants to accept bookings if explicit dev flag is enabled
    if (
      process.env.NODE_ENV === 'development' &&
      process.env.ALLOW_DEV_BOOKINGS === 'true' &&
      tenant.status === TenantStatus.ACTIVE
    ) {
      return true;
    }

    return (
      tenant.status === TenantStatus.ACTIVE &&
      tenant.razorpay?.onboardingStatus === RazorpayOnboardingStatus.ACTIVATED
    );
  }

  /**
   * Generates step-by-step onboarding checklist.
   */
  async getOnboardingChecklist(tenantId: string): Promise<OnboardingChecklist> {
    const tenant = await this.tenantModel.findById(tenantId).exec();
    if (!tenant) {
      throw new NotFoundException({
        code: 'TENANT_NOT_FOUND',
        message: 'Tenant not found',
      });
    }

    const docs = tenant.kyc?.documents || [];
    const hasPanDoc = docs.some(d => d.type === KycDocType.PAN_CARD);
    const hasChequeDoc = docs.some(d => d.type === KycDocType.CANCELLED_CHEQUE);
    const hasIdDoc = docs.some(
      d => d.type === KycDocType.ID_PROOF || d.type === KycDocType.ADDRESS_PROOF,
    );
    const mandatoryDocsComplete = hasPanDoc && hasChequeDoc && hasIdDoc;

    const isProfileDone = Boolean(
      tenant.businessName &&
      tenant.contactPhone &&
      tenant.contactEmail &&
      tenant.address?.city &&
      tenant.address?.state,
    );

    const hasLinkedAccount = Boolean(tenant.razorpay?.linkedAccountId);
    const isRazorpayActivated =
      tenant.razorpay?.onboardingStatus === RazorpayOnboardingStatus.ACTIVATED;
    const isAdminApproved = tenant.status === TenantStatus.ACTIVE;

    const steps: ChecklistStep[] = [
      {
        key: 'business_profile',
        title: 'Business Profile Registered',
        done: isProfileDone,
        reason: isProfileDone
          ? 'Business name and contact details provided.'
          : 'Incomplete business name or contact address.',
      },
      {
        key: 'kyc_documents',
        title: 'Mandatory KYC Documents Uploaded',
        done: mandatoryDocsComplete,
        reason: mandatoryDocsComplete
          ? 'PAN, cancelled cheque, and identity proof uploaded.'
          : `Missing mandatory documents (${[
              !hasPanDoc && 'PAN card',
              !hasChequeDoc && 'Cancelled cheque',
              !hasIdDoc && 'ID/Address proof',
            ]
              .filter(Boolean)
              .join(', ')}).`,
      },
      {
        key: 'kyc_submission',
        title: 'Bank & Tax Details Submitted',
        done: Boolean(tenant.kyc?.panLast4 && tenant.kyc?.bankAccountLast4),
        reason:
          tenant.kyc?.panLast4 && tenant.kyc?.bankAccountLast4
            ? `Submitted (PAN ending in ${tenant.kyc.panLast4}, A/C ending in ${tenant.kyc.bankAccountLast4}).`
            : 'Tax and settlement bank details not yet submitted.',
      },
      {
        key: 'razorpay_linked_account',
        title: 'Razorpay Route Account Created',
        done: hasLinkedAccount,
        reason: hasLinkedAccount
          ? `Linked account ID: ${tenant.razorpay.linkedAccountId}`
          : 'Pending linked account generation with Razorpay.',
      },
      {
        key: 'razorpay_activation',
        title: 'Razorpay Payouts Activated',
        done: isRazorpayActivated,
        reason: isRazorpayActivated
          ? 'Razorpay verified and activated settlements.'
          : `Current gateway status: ${tenant.razorpay?.onboardingStatus || 'NOT_STARTED'}`,
      },
      {
        key: 'admin_approval',
        title: 'Platform Administrator Approval',
        done: isAdminApproved,
        reason: isAdminApproved
          ? 'Tenant approved and active on platform.'
          : `Current platform status: ${tenant.status}${
              tenant.kyc?.rejectionReason ? ` (Reason: ${tenant.kyc.rejectionReason})` : ''
            }`,
      },
    ];

    const canGoLive = isAdminApproved && isRazorpayActivated;

    return {
      tenantId: tenant.id.toString(),
      businessName: tenant.businessName,
      canGoLive,
      status: tenant.status,
      kycStatus: tenant.kyc?.status || KycStatus.NOT_STARTED,
      razorpayStatus: tenant.razorpay?.onboardingStatus || RazorpayOnboardingStatus.NOT_STARTED,
      steps,
    };
  }
}
