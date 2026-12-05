import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { ClientSession, Model, Types } from 'mongoose';
import { Tenant, TenantDocument, KycDocumentItem } from '../schemas/tenant.schema';
import { TenantStatus, KycStatus, RazorpayOnboardingStatus } from '@turfhub/shared';
import { escapeRegex } from '../../../common/utils/regex.util';

@Injectable()
export class TenantRepository {
  constructor(
    @InjectModel(Tenant.name)
    private readonly tenantModel: Model<TenantDocument>,
  ) {}

  async findById(tenantId: string | Types.ObjectId): Promise<TenantDocument | null> {
    return this.tenantModel.findById(tenantId).exec();
  }

  async findBySlug(slug: string): Promise<TenantDocument | null> {
    return this.tenantModel.findOne({ slug: slug.toLowerCase() }).exec();
  }

  async findByLinkedAccountId(linkedAccountId: string): Promise<TenantDocument | null> {
    return this.tenantModel.findOne({ 'razorpay.linkedAccountId': linkedAccountId }).exec();
  }

  async countByOwnerUserId(ownerUserId: string | Types.ObjectId): Promise<number> {
    return this.tenantModel
      .countDocuments({
        ownerUserId: new Types.ObjectId(ownerUserId),
        deletedAt: null,
      })
      .exec();
  }

  async create(data: Partial<Tenant>, session?: ClientSession): Promise<TenantDocument> {
    if (session) {
      const [created] = await this.tenantModel.create([data], { session });
      return created!;
    }
    return this.tenantModel.create(data);
  }

  async updateBusinessProfile(
    tenantId: string,
    update: {
      businessName?: string;
      contactPhone?: string;
      contactEmail?: string;
      city?: string;
      state?: string;
    },
  ): Promise<TenantDocument | null> {
    const $set: Record<string, any> = {};
    if (update.businessName) $set.businessName = update.businessName;
    if (update.contactPhone) $set.contactPhone = update.contactPhone;
    if (update.contactEmail) $set.contactEmail = update.contactEmail.toLowerCase();
    if (update.city) $set['address.city'] = update.city;
    if (update.state) $set['address.state'] = update.state;

    return this.tenantModel.findByIdAndUpdate(tenantId, { $set }, { new: true }).exec();
  }

  async addKycDocument(tenantId: string, doc: KycDocumentItem): Promise<TenantDocument | null> {
    // Replace doc of same type if already uploaded, or push new
    const tenant = await this.tenantModel.findById(tenantId).exec();
    if (!tenant) return null;

    const existingDocs = (tenant.kyc?.documents || []).filter(d => d.type !== doc.type);
    existingDocs.push(doc);

    return this.tenantModel
      .findByIdAndUpdate(
        tenantId,
        {
          $set: {
            'kyc.documents': existingDocs,
          },
        },
        { new: true },
      )
      .exec();
  }

  async updateKycSubmission(
    tenantId: string,
    data: {
      panLast4: string;
      bankAccountLast4: string;
      gstin?: string;
      linkedAccountId: string;
      onboardingStatus: RazorpayOnboardingStatus;
    },
  ): Promise<TenantDocument | null> {
    return this.tenantModel
      .findByIdAndUpdate(
        tenantId,
        {
          $set: {
            'kyc.panLast4': data.panLast4,
            'kyc.bankAccountLast4': data.bankAccountLast4,
            'kyc.gstin': data.gstin,
            'kyc.status': KycStatus.PENDING,
            'kyc.rejectionReason': null,
            'razorpay.linkedAccountId': data.linkedAccountId,
            'razorpay.onboardingStatus': data.onboardingStatus,
          },
        },
        { new: true },
      )
      .exec();
  }

  async updateRazorpayStatus(
    tenantId: string,
    status: RazorpayOnboardingStatus,
    activatedAt?: Date,
  ): Promise<TenantDocument | null> {
    const $set: Record<string, any> = {
      'razorpay.onboardingStatus': status,
    };
    if (activatedAt) {
      $set['razorpay.activatedAt'] = activatedAt;
    }

    return this.tenantModel.findByIdAndUpdate(tenantId, { $set }, { new: true }).exec();
  }

  async updateStatus(
    tenantId: string,
    status: TenantStatus,
    rejectionReason?: string,
  ): Promise<TenantDocument | null> {
    const $set: Record<string, any> = { status };
    if (status === TenantStatus.ACTIVE) {
      $set['kyc.status'] = KycStatus.VERIFIED;
      $set['kyc.rejectionReason'] = null;
    } else if (rejectionReason) {
      $set['kyc.rejectionReason'] = rejectionReason;
    }

    return this.tenantModel.findByIdAndUpdate(tenantId, { $set }, { new: true }).exec();
  }

  async rejectKyc(tenantId: string, reason: string): Promise<TenantDocument | null> {
    return this.tenantModel
      .findByIdAndUpdate(
        tenantId,
        {
          $set: {
            'kyc.status': KycStatus.REJECTED,
            'kyc.rejectionReason': reason,
          },
        },
        { new: true },
      )
      .exec();
  }

  async updateCommission(tenantId: string, commissionBps: number): Promise<TenantDocument | null> {
    return this.tenantModel
      .findByIdAndUpdate(tenantId, { $set: { commissionBps } }, { new: true })
      .exec();
  }

  async updateFeatures(
    tenantId: string,
    features: { scoring?: boolean },
  ): Promise<TenantDocument | null> {
    const $set: Record<string, unknown> = {};
    if (features.scoring !== undefined) $set['features.scoring'] = features.scoring;
    return this.tenantModel.findByIdAndUpdate(tenantId, { $set }, { new: true }).exec();
  }

  async findAllPaginated(params: {
    page: number;
    limit: number;
    status?: TenantStatus;
    kycStatus?: KycStatus;
    razorpayStatus?: RazorpayOnboardingStatus;
    city?: string;
    search?: string;
  }): Promise<{ items: TenantDocument[]; total: number }> {
    const { page, limit, status, kycStatus, razorpayStatus, city, search } = params;
    const filter: Record<string, any> = { deletedAt: null };

    if (status) filter.status = status;
    if (kycStatus) filter['kyc.status'] = kycStatus;
    if (razorpayStatus) filter['razorpay.onboardingStatus'] = razorpayStatus;
    if (city) filter['address.city'] = new RegExp(escapeRegex(city.trim().slice(0, 100)), 'i');
    if (search) {
      const safeSearch = escapeRegex(search.trim().slice(0, 100));
      filter.$or = [
        { businessName: { $regex: safeSearch, $options: 'i' } },
        { contactPhone: { $regex: safeSearch, $options: 'i' } },
        { slug: { $regex: safeSearch, $options: 'i' } },
      ];
    }

    const [items, total] = await Promise.all([
      this.tenantModel
        .find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .exec(),
      this.tenantModel.countDocuments(filter).exec(),
    ]);

    return { items, total };
  }
}
