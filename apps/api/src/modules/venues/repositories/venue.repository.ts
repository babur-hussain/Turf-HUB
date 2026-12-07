import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Venue, VenueDocument } from '../schemas/venue.schema';
import { TenantScopedRepository } from '../../../common/database/tenant-scoped.repository';
import { escapeRegex } from '../../../common/utils/regex.util';
import { VenueStatus, SportType } from '@turfhub/shared';

@Injectable()
export class VenueRepository extends TenantScopedRepository<VenueDocument> {
  constructor(@InjectModel(Venue.name) venueModel: Model<VenueDocument>) {
    super(venueModel);
  }

  async findBySlug(slug: string): Promise<VenueDocument | null> {
    return this.findOne({ slug: slug.toLowerCase() });
  }

  async checkCitySlugExists(
    city: string,
    slug: string,
    excludeId?: string | Types.ObjectId,
  ): Promise<boolean> {
    const filter: Record<string, any> = {
      'address.city': new RegExp(`^${escapeRegex(city.trim().slice(0, 100))}$`, 'i'),
      slug: slug.toLowerCase(),
    };
    if (excludeId) {
      filter._id = { $ne: new Types.ObjectId(excludeId) };
    }
    // Check city-wide slug uniqueness across all venues
    const count = await this.model.countDocuments(filter, { bypassTenantGuard: true } as any);
    return count > 0;
  }

  async countByTenant(): Promise<number> {
    return this.count({});
  }

  async updatePricingSummary(
    venueId: string | Types.ObjectId,
    summary: {
      minPricePaise?: number;
      priceRange?: { minPaise: number; maxPaise: number };
      sports?: SportType[];
    },
  ): Promise<VenueDocument | null> {
    const $set: Record<string, any> = {};
    if (summary.minPricePaise !== undefined) $set.minPricePaise = summary.minPricePaise;
    if (summary.priceRange !== undefined) $set.priceRange = summary.priceRange;
    if (summary.sports !== undefined) $set.sports = summary.sports;

    return this.findByIdAndUpdate(venueId, { $set });
  }

  async updateClosedDates(
    venueId: string | Types.ObjectId,
    closedDates: Date[],
  ): Promise<VenueDocument | null> {
    return this.findByIdAndUpdate(venueId, { $set: { closedDates } });
  }

  async updateRating(
    venueId: string | Types.ObjectId,
    averageRating: number,
    reviewCount: number,
  ): Promise<void> {
    await this.model.updateOne(
      { _id: new Types.ObjectId(venueId) },
      { $set: { averageRating, reviewCount } },
      { bypassTenantGuard: true } as any,
    );
  }

  async findPublicVenuesByIds(
    venueIds: (string | Types.ObjectId)[],
    projection = 'name slug city',
  ): Promise<any[]> {
    return this.model
      .find({ _id: { $in: venueIds.map(id => new Types.ObjectId(id)) } }, projection, {
        bypassTenantGuard: true,
      } as any)
      .lean();
  }

  async findPublicVenueIdsByCity(city: string): Promise<Types.ObjectId[]> {
    const escaped = city.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const docs = await this.model
      .find(
        {
          'address.city': new RegExp(`^${escaped}$`, 'i'),
          deletedAt: null,
        },
        '_id',
        { bypassTenantGuard: true } as any,
      )
      .lean();
    return docs.map((d: any) => d._id as Types.ObjectId);
  }

  async updateStatus(
    venueId: string | Types.ObjectId,
    status: VenueStatus,
    options?: { pausedReason?: string; pausedBySuspension?: boolean },
  ): Promise<VenueDocument | null> {
    const $set: Record<string, any> = { status };
    if (options?.pausedReason !== undefined) $set.pausedReason = options.pausedReason;
    if (options?.pausedBySuspension !== undefined)
      $set.pausedBySuspension = options.pausedBySuspension;

    return this.findByIdAndUpdate(venueId, { $set });
  }

  async softDelete(venueId: string | Types.ObjectId): Promise<VenueDocument | null> {
    return this.findByIdAndUpdate(venueId, { $set: { deletedAt: new Date() } });
  }

  // Admin & Public queries (bypass tenant guard as they aggregate cross-tenant)
  async adminFindById(venueId: string | Types.ObjectId): Promise<VenueDocument | null> {
    return (this.model as any)
      .findById(new Types.ObjectId(venueId), null, { bypassTenantGuard: true })
      .populate('tenantId', 'businessName slug status contactEmail contactPhone')
      .exec();
  }

  async adminUpdateStatus(
    venueId: string | Types.ObjectId,
    status: VenueStatus,
    options?: { pausedReason?: string; pausedBySuspension?: boolean },
  ): Promise<VenueDocument | null> {
    const $set: Record<string, any> = { status };
    if (options?.pausedReason !== undefined) $set.pausedReason = options.pausedReason;
    if (options?.pausedBySuspension !== undefined)
      $set.pausedBySuspension = options.pausedBySuspension;

    return (this.model as any)
      .findByIdAndUpdate(
        new Types.ObjectId(venueId),
        { $set },
        { new: true, bypassTenantGuard: true },
      )
      .exec();
  }

  async adminFindVenues(filter: {
    status?: VenueStatus;
    city?: string;
    tenantId?: string;
    limit?: number;
    skip?: number;
  }): Promise<{ venues: VenueDocument[]; total: number }> {
    const q: Record<string, any> = { deletedAt: null };
    if (filter.status) q.status = filter.status;
    if (filter.city)
      q['address.city'] = new RegExp(escapeRegex(filter.city.trim().slice(0, 100)), 'i');
    if (filter.tenantId) q.tenantId = new Types.ObjectId(filter.tenantId);

    const [venues, total] = await Promise.all([
      (this.model as any)
        .find(q, null, { bypassTenantGuard: true })
        .sort({ createdAt: -1 })
        .skip(filter.skip || 0)
        .limit(filter.limit || 20)
        .populate('tenantId', 'businessName slug status contactEmail contactPhone')
        .exec(),
      (this.model as any).countDocuments(q, { bypassTenantGuard: true }),
    ]);

    return { venues, total };
  }

  async findLiveVenueBySlug(slug: string): Promise<VenueDocument | null> {
    return (this.model as any)
      .findOne({ slug: slug.toLowerCase(), status: VenueStatus.LIVE, deletedAt: null }, null, {
        bypassTenantGuard: true,
      })
      .exec();
  }

  async getDistinctLiveCities(): Promise<string[]> {
    const query = (this.model as any).distinct('address.city', {
      status: { $in: [VenueStatus.LIVE, VenueStatus.PENDING_REVIEW] },
      deletedAt: null,
    });
    query.setOptions({ bypassTenantGuard: true });
    const cities = await query.exec();
    return cities.filter(Boolean).sort();
  }

  async updatePricingSummaryWithTenant(
    venueId: string | Types.ObjectId,
    tenantId: Types.ObjectId,
    summary: {
      minPricePaise?: number;
      priceRange?: { minPaise: number; maxPaise: number };
      sports?: SportType[];
    },
  ): Promise<VenueDocument | null> {
    const $set: Record<string, any> = {};
    if (summary.minPricePaise !== undefined) $set.minPricePaise = summary.minPricePaise;
    if (summary.priceRange !== undefined) $set.priceRange = summary.priceRange;
    if (summary.sports !== undefined) $set.sports = summary.sports;

    return (this.model as any)
      .findOneAndUpdate(
        { _id: new Types.ObjectId(venueId), tenantId },
        { $set },
        { new: true, bypassTenantGuard: true },
      )
      .exec();
  }

  async getSitemapData(): Promise<Array<{ slug: string; updatedAt: Date }>> {
    const docs = await (this.model as any)
      .find(
        { status: VenueStatus.LIVE, deletedAt: null },
        { slug: 1, updatedAt: 1 },
        { bypassTenantGuard: true },
      )
      .lean()
      .exec();
    return docs.map((d: any) => ({ slug: d.slug, updatedAt: d.updatedAt }));
  }
}
