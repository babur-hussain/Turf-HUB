import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import crypto from 'crypto';
import { VenueStatus, TenantStatus, SportType } from '@turfhub/shared';
import { Venue, VenueDocument } from '../schemas/venue.schema';
import { Ground, GroundDocument } from '../schemas/ground.schema';
import { Tenant, TenantDocument } from '../../tenants/schemas/tenant.schema';
import { RedisService } from '../../../database/redis.service';

export interface PublicVenueSearchQuery {
  city?: string;
  sport?: SportType | SportType[];
  amenities?: string | string[];
  minPrice?: number;
  maxPrice?: number;
  minRating?: number;
  q?: string;
  lat?: number;
  lng?: number;
  radiusKm?: number;
  sort?: 'distance' | 'price' | 'rating' | 'popularity';
  limit?: number;
  cursor?: string;
}

export interface PublicVenueListItemDto {
  id: string;
  slug: string;
  name: string;
  coverUrl: string | null;
  city: string;
  sports: SportType[];
  minPricePaise: number;
  rating: {
    avg: number;
    count: number;
  };
  distanceMeters?: number;
}

@Injectable()
export class PublicVenueService {
  private readonly defaultLimit = 20;
  private readonly maxLimit = 30;

  constructor(
    @InjectModel(Venue.name) private readonly venueModel: Model<VenueDocument>,
    @InjectModel(Ground.name) private readonly groundModel: Model<GroundDocument>,
    @InjectModel(Tenant.name) private readonly tenantModel: Model<TenantDocument>,
    private readonly redisService: RedisService,
  ) {}

  /**
   * Generates a stable hash for caching query responses.
   */
  private generateCacheKey(prefix: string, params: Record<string, any>): string {
    const sortedString = JSON.stringify(params, Object.keys(params).sort());
    const hash = crypto.createHash('md5').update(sortedString).digest('hex');
    return `public:${prefix}:${hash}`;
  }

  /**
   * Search LIVE venues of ACTIVE tenants.
   */
  async searchVenues(query: PublicVenueSearchQuery): Promise<{
    items: PublicVenueListItemDto[];
    nextCursor: string | null;
    hasMore: boolean;
  }> {
    const cacheKey = this.generateCacheKey('venues:search', query);
    const cached = await this.redisService.get(cacheKey);
    if (cached) {
      try {
        return JSON.parse(cached);
      } catch {
        // ignore parse error and fetch fresh
      }
    }

    // 1. Get all active tenant IDs
    const activeTenants = await this.tenantModel
      .find({ status: TenantStatus.ACTIVE }, { _id: 1 })
      .lean()
      .exec();
    const activeTenantIds = activeTenants.map(t => t._id);

    const limit = Math.min(Number(query.limit) || this.defaultLimit, this.maxLimit);

    // Build Match criteria
    const matchFilter: Record<string, any> = {
      tenantId: { $in: activeTenantIds },
      status: VenueStatus.LIVE,
      deletedAt: null,
    };

    if (query.city) {
      matchFilter['address.city'] = new RegExp(`^${query.city}$`, 'i');
    }

    if (query.sport) {
      const sports = Array.isArray(query.sport) ? query.sport : [query.sport];
      matchFilter.sports = { $in: sports };
    }

    if (query.amenities) {
      const ams = Array.isArray(query.amenities) ? query.amenities : [query.amenities];
      matchFilter.amenities = { $all: ams };
    }

    if (query.minPrice !== undefined || query.maxPrice !== undefined) {
      matchFilter.minPricePaise = {};
      if (query.minPrice !== undefined) matchFilter.minPricePaise.$gte = Number(query.minPrice);
      if (query.maxPrice !== undefined) matchFilter.minPricePaise.$lte = Number(query.maxPrice);
    }

    if (query.minRating !== undefined) {
      matchFilter['rating.avg'] = { $gte: Number(query.minRating) };
    }

    if (query.q) {
      matchFilter.$or = [
        { name: new RegExp(query.q, 'i') },
        { description: new RegExp(query.q, 'i') },
        { 'address.city': new RegExp(query.q, 'i') },
      ];
    }

    // --- EXTENSION POINT: Date/time slot availability filtering (Prompt 6) ---
    // In Prompt 6, slot availability filters (e.g., date, startTime, duration)
    // will join or lookup through slots collection here.

    const pipeline: any[] = [];

    // GeoNear aggregation if lat & lng provided
    const isGeo = query.lat !== undefined && query.lng !== undefined;
    if (isGeo) {
      const maxDistance = (Number(query.radiusKm) || 25) * 1000; // in meters
      pipeline.push({
        $geoNear: {
          near: {
            type: 'Point',
            coordinates: [Number(query.lng), Number(query.lat)],
          },
          distanceField: 'distanceMeters',
          maxDistance,
          spherical: true,
          query: matchFilter,
        },
      });
    } else {
      pipeline.push({ $match: matchFilter });
    }

    // Sorting
    let sortStage: any = { createdAt: -1 };
    if (isGeo && (!query.sort || query.sort === 'distance')) {
      sortStage = { distanceMeters: 1 };
    } else if (query.sort === 'price') {
      sortStage = { minPricePaise: 1, _id: 1 };
    } else if (query.sort === 'rating') {
      sortStage = { 'rating.avg': -1, 'rating.count': -1, _id: 1 };
    } else if (query.sort === 'popularity') {
      sortStage = { 'rating.count': -1, 'rating.avg': -1, _id: 1 };
    }
    pipeline.push({ $sort: sortStage });

    // Cursor pagination (decoding cursor as base64 offset or ID)
    let skip = 0;
    if (query.cursor) {
      try {
        const decoded = Buffer.from(query.cursor, 'base64').toString('ascii');
        skip = parseInt(decoded, 10) || 0;
      } catch {
        skip = 0;
      }
    }
    pipeline.push({ $skip: skip });
    pipeline.push({ $limit: limit + 1 });

    // Projection: LEAN DTO ONLY! No private fields.
    pipeline.push({
      $project: {
        _id: 1,
        slug: 1,
        name: 1,
        photos: 1,
        address: 1,
        sports: 1,
        minPricePaise: 1,
        rating: 1,
        distanceMeters: 1,
      },
    });

    const results = await this.venueModel.aggregate(pipeline).exec();

    const hasMore = results.length > limit;
    const itemsRaw = hasMore ? results.slice(0, limit) : results;

    const items: PublicVenueListItemDto[] = itemsRaw.map(v => ({
      id: v._id.toString(),
      slug: v.slug,
      name: v.name,
      coverUrl: v.photos && v.photos.length > 0 ? v.photos[0] : null,
      city: v.address?.city || '',
      sports: v.sports || [],
      minPricePaise: v.minPricePaise || 0,
      rating: {
        avg: v.rating?.avg || 0,
        count: v.rating?.count || 0,
      },
      distanceMeters: v.distanceMeters !== undefined ? Math.round(v.distanceMeters) : undefined,
    }));

    const nextCursor = hasMore ? Buffer.from(String(skip + limit)).toString('base64') : null;

    const response = { items, nextCursor, hasMore };
    // Cache for 60 seconds
    await this.redisService.set(cacheKey, JSON.stringify(response), 60);

    return response;
  }

  /**
   * Detailed public venue profile by slug.
   */
  async getVenueBySlug(slug: string) {
    const cacheKey = `public:venue:detail:${slug.toLowerCase()}`;
    const cached = await this.redisService.get(cacheKey);
    if (cached) {
      try {
        return JSON.parse(cached);
      } catch {
        // ignore
      }
    }

    const venue = await this.venueModel
      .findOne({ slug: slug.toLowerCase(), status: VenueStatus.LIVE, deletedAt: null }, null, {
        bypassTenantGuard: true,
      } as any)
      .exec();

    if (!venue) {
      throw new NotFoundException({
        code: 'VENUE_NOT_FOUND',
        message: 'Venue not found or not active',
      });
    }

    // Verify tenant is active
    const tenant = await this.tenantModel.findById(venue.tenantId).exec();
    if (!tenant || tenant.status !== TenantStatus.ACTIVE) {
      throw new NotFoundException({ code: 'VENUE_NOT_FOUND', message: 'Venue is not available' });
    }

    // Fetch active grounds for this venue (public fields only)
    const grounds = await this.groundModel
      .find(
        { venueId: venue._id, status: 'ACTIVE', deletedAt: null },
        {
          _id: 1,
          name: 1,
          sport: 1,
          sizeLabel: 1,
          surface: 1,
          capacity: 1,
          slotDurationMinutes: 1,
          operatingHours: 1,
        },
        { bypassTenantGuard: true } as any,
      )
      .exec();

    const response = {
      id: venue.id,
      slug: venue.slug,
      name: venue.name,
      description: venue.description,
      sports: venue.sports,
      amenities: venue.amenities,
      photos: venue.photos,
      address: venue.address,
      location: venue.location,
      rating: venue.rating,
      rules: venue.rules,
      cancellationPolicy: venue.cancellationPolicy,
      timezone: venue.timezone,
      pricing: {
        fromPricePaise: venue.minPricePaise || 0,
        priceRange: venue.priceRange || { minPaise: venue.minPricePaise || 0, maxPaise: 0 },
      },
      grounds: grounds.map(g => ({
        id: g.id,
        name: g.name,
        sport: g.sport,
        sizeLabel: g.sizeLabel,
        surface: g.surface,
        capacity: g.capacity,
        slotDurationMinutes: g.slotDurationMinutes,
        operatingHours: g.operatingHours,
      })),
    };

    await this.redisService.set(cacheKey, JSON.stringify(response), 60);

    return response;
  }

  async getSitemap() {
    return this.venueModel
      .find({ status: VenueStatus.LIVE, deletedAt: null }, { slug: 1, updatedAt: 1 }, {
        bypassTenantGuard: true,
      } as any)
      .lean()
      .exec();
  }
}
