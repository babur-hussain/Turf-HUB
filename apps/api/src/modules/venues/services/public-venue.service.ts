import { Injectable, NotFoundException, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import crypto from 'crypto';
import { VenueStatus, TenantStatus, SportType } from '@turfhub/shared';
import { Venue, VenueDocument } from '../schemas/venue.schema';
import { Ground, GroundDocument } from '../schemas/ground.schema';
import { Tenant, TenantDocument } from '../../tenants/schemas/tenant.schema';
import { RedisService } from '../../../database/redis.service';
import { escapeRegex } from '../../../common/utils/regex.util';
import {
  PublicSlotReader,
  CandidateVenueResult,
} from '../../availability/services/public-slot-reader.service';

export interface PublicVenueSearchQuery {
  status?: VenueStatus;
  city?: string;
  sport?: SportType | SportType[];
  amenities?: string | string[];
  minPrice?: number;
  maxPrice?: number;
  minRating?: number;
  q?: string;
  search?: string;
  lat?: number;
  lng?: number;
  radiusKm?: number;
  date?: string;
  startTime?: string;
  durationMinutes?: number;
  mode?: 'exact' | 'window';
  windowFrom?: string;
  windowTo?: string;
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
  availableFromPaise?: number;
  nextAvailableStart?: string;
  availableStartTimes?: string[];
}

@Injectable()
export class PublicVenueService {
  private readonly defaultLimit = 20;
  private readonly maxLimit = 50;

  constructor(
    @InjectModel(Venue.name) private readonly venueModel: Model<VenueDocument>,
    @InjectModel(Ground.name) private readonly groundModel: Model<GroundDocument>,
    @InjectModel(Tenant.name) private readonly tenantModel: Model<TenantDocument>,
    private readonly redisService: RedisService,
    @Optional() private readonly publicSlotReader?: PublicSlotReader,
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
      status: query.status || VenueStatus.LIVE,
      deletedAt: null,
    };

    if (query.city) {
      matchFilter['address.city'] = new RegExp(
        `^${escapeRegex(query.city.trim().slice(0, 100))}$`,
        'i',
      );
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

    const searchTerm = query.q || query.search;
    if (searchTerm) {
      const safeTerm = escapeRegex(searchTerm.trim().slice(0, 100));
      matchFilter.$or = [
        { name: new RegExp(safeTerm, 'i') },
        { description: new RegExp(safeTerm, 'i') },
        { 'address.city': new RegExp(safeTerm, 'i') },
      ];
    }

    // --- Date/time slot availability filtering (Prompt 6) ---
    let candidateResult: CandidateVenueResult | null = null;
    if (query.date && this.publicSlotReader) {
      const dtCacheKey = this.generateCacheKey('venues:dtcandidate', {
        date: query.date,
        startTime: query.startTime,
        durationMinutes: query.durationMinutes,
        sport: query.sport,
        mode: query.mode,
        windowFrom: query.windowFrom,
        windowTo: query.windowTo,
      });

      const cachedCandidates = await this.redisService.get(dtCacheKey);
      if (cachedCandidates) {
        try {
          const parsed = JSON.parse(cachedCandidates);
          candidateResult = {
            candidateVenueIds: parsed.candidateVenueIds.map((id: string) => new Types.ObjectId(id)),
            availableFromPaiseMap: new Map(Object.entries(parsed.availableFromPaiseMap || {})),
            venueStartTimesMap: new Map(Object.entries(parsed.venueStartTimesMap || {})),
          };
        } catch {
          // fetch fresh
        }
      }

      if (!candidateResult) {
        candidateResult = await this.publicSlotReader.findCandidateVenuesForDateTime({
          dateStr: query.date,
          startTimeStr: query.startTime,
          durationMinutes: query.durationMinutes,
          sport: Array.isArray(query.sport) ? query.sport[0] : query.sport,
          mode: query.mode,
          windowFromStr: query.windowFrom,
          windowToStr: query.windowTo,
        });

        const toCache = {
          candidateVenueIds: candidateResult.candidateVenueIds.map(id => id.toString()),
          availableFromPaiseMap: Object.fromEntries(candidateResult.availableFromPaiseMap),
          venueStartTimesMap: Object.fromEntries(candidateResult.venueStartTimesMap),
        };
        await this.redisService.set(dtCacheKey, JSON.stringify(toCache), 30); // 30s cache
      }

      if (candidateResult.candidateVenueIds.length === 0) {
        return { items: [], nextCursor: null, hasMore: false };
      }

      matchFilter._id = { $in: candidateResult.candidateVenueIds };
    }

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

    const items: PublicVenueListItemDto[] = itemsRaw.map(v => {
      const vId = v._id.toString();
      const availableFromPaise = candidateResult?.availableFromPaiseMap.get(vId);
      const availableStartTimes = candidateResult?.venueStartTimesMap.get(vId);
      const nextAvailableStart =
        availableStartTimes && availableStartTimes.length > 0
          ? availableStartTimes[0]
          : query.startTime;

      return {
        id: vId,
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
        availableFromPaise: availableFromPaise ?? (query.date ? v.minPricePaise : undefined),
        nextAvailableStart: query.date ? nextAvailableStart : undefined,
        availableStartTimes,
      };
    });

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

    let venue = await this.venueModel
      .findOne({ slug: slug.toLowerCase(), status: VenueStatus.LIVE, deletedAt: null }, null, {
        bypassTenantGuard: true,
      } as any)
      .exec();

    if (!venue && Types.ObjectId.isValid(slug)) {
      venue = await this.venueModel
        .findOne(
          { _id: new Types.ObjectId(slug), status: VenueStatus.LIVE, deletedAt: null },
          null,
          {
            bypassTenantGuard: true,
          } as any,
        )
        .exec();
    }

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
      status: venue.status,
      city: venue.address?.city || '',
      description: venue.description,
      sports: venue.sports,
      amenities: venue.amenities,
      photos: venue.photos,
      images: venue.photos,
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
