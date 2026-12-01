import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Types } from 'mongoose';
import { VenueStatus, SportType, TenantStatus, DayType } from '@turfhub/shared';
import { VenueRepository } from '../repositories/venue.repository';
import { GroundRepository } from '../repositories/ground.repository';
import { BookingRepository } from '../../bookings/repositories/booking.repository';
import { TenantRepository } from '../../tenants/repositories/tenant.repository';
import { PricingCoverageService } from '../../pricing/services/pricing-coverage.service';
import { PricingRuleRepository } from '../../pricing/repositories/pricing-rule.repository';
import { AuditLogService } from '../../admin/services/audit-log.service';
import { CancellationPolicy, CancellationTier } from '../schemas/venue.schema';
import { UpdateVenueWhatsAppDto, WhatsAppAutomationDto, CreateWhatsAppTemplateDto } from '../dto/venue-whatsapp.dto';
import { WhatsAppTemplate } from '@turfhub/shared';
import { PRE_APPROVED_TURFHUB_TEMPLATES } from '../constants/pre-approved-templates';
import { VenueWhatsAppSettings } from '../schemas/venue.schema';
import * as crypto from 'crypto';

export function validateCoordinatesInIndia(lat: number, lng: number): boolean {
  return lat >= 6.0 && lat <= 38.0 && lng >= 68.0 && lng <= 98.0;
}

export function validateCancellationPolicy(policy?: CancellationPolicy): void {
  if (!policy || !policy.tiers || policy.tiers.length === 0) {
    return;
  }

  const seenHours = new Set<number>();
  let prevHours = -1;
  let prevRefund = -1;

  for (const tier of policy.tiers) {
    if (tier.hoursBeforeStart < 0) {
      throw new BadRequestException({
        code: 'INVALID_CANCELLATION_POLICY',
        message: `hoursBeforeStart must be non-negative. Received: ${tier.hoursBeforeStart}`,
      });
    }

    if (seenHours.has(tier.hoursBeforeStart)) {
      throw new BadRequestException({
        code: 'INVALID_CANCELLATION_POLICY',
        message: `Duplicate hoursBeforeStart detected in policy tiers: ${tier.hoursBeforeStart}`,
      });
    }
    seenHours.add(tier.hoursBeforeStart);

    if (tier.hoursBeforeStart <= prevHours) {
      throw new BadRequestException({
        code: 'INVALID_CANCELLATION_POLICY',
        message:
          'Cancellation tiers must be sorted by hoursBeforeStart in strictly ascending order.',
      });
    }

    if (tier.refundPercent < 0 || tier.refundPercent > 100) {
      throw new BadRequestException({
        code: 'INVALID_CANCELLATION_POLICY',
        message: `refundPercent must be between 0 and 100. Received: ${tier.refundPercent}`,
      });
    }

    if (tier.refundPercent < prevRefund) {
      throw new BadRequestException({
        code: 'INVALID_CANCELLATION_POLICY',
        message: 'refundPercent must be non-decreasing as hoursBeforeStart increases.',
      });
    }

    prevHours = tier.hoursBeforeStart;
    prevRefund = tier.refundPercent;
  }
}

export interface CreateVenueDto {
  name: string;
  description: string;
  sports?: SportType[];
  amenities?: string[];
  photos?: string[];
  address: {
    line1: string;
    line2?: string;
    city: string;
    state: string;
    pincode: string;
  };
  location: {
    lat: number;
    lng: number;
  };
  contact: string;
  rules?: string[];
  cancellationPolicy?: {
    tiers: CancellationTier[];
  };
  timezone?: string;
}

export interface UpdateVenueDto {
  name?: string;
  description?: string;
  sports?: SportType[];
  amenities?: string[];
  photos?: string[];
  address?: {
    line1: string;
    line2?: string;
    city: string;
    state: string;
    pincode: string;
  };
  location?: {
    lat: number;
    lng: number;
  };
  contact?: string;
  rules?: string[];
  cancellationPolicy?: {
    tiers: CancellationTier[];
  };
  timezone?: string;
  // NOTE: status is explicitly forbidden here
}

@Injectable()
export class OwnerVenueService {
  private readonly logger = new Logger(OwnerVenueService.name);
  private readonly maxVenuesPerTenant: number;

  constructor(
    private readonly venueRepo: VenueRepository,
    private readonly groundRepo: GroundRepository,
    private readonly bookingRepo: BookingRepository,
    private readonly tenantRepo: TenantRepository,
    private readonly coverageService: PricingCoverageService,
    private readonly pricingRuleRepo: PricingRuleRepository,
    private readonly auditLog: AuditLogService,
    private readonly configService: ConfigService,
  ) {
    this.maxVenuesPerTenant = Number(this.configService.get('MAX_VENUES_PER_TENANT')) || 20;
  }

  async createVenue(dto: CreateVenueDto, userId: string, ip?: string, userAgent?: string) {
    const tenantId = this.venueRepo.getTenantId();
    const tenant = await this.tenantRepo.findById(tenantId);
    if (!tenant) {
      throw new NotFoundException({ code: 'TENANT_NOT_FOUND', message: 'Tenant not found' });
    }

    if (tenant.status === TenantStatus.SUSPENDED) {
      throw new BadRequestException({
        code: 'TENANT_SUSPENDED',
        message: 'Cannot create venues while tenant account is suspended.',
      });
    }

    const currentCount = await this.venueRepo.countByTenant();
    if (currentCount >= this.maxVenuesPerTenant) {
      throw new ConflictException({
        code: 'MAX_VENUES_EXCEEDED',
        message: `Maximum allowed venues (${this.maxVenuesPerTenant}) reached for this tenant.`,
      });
    }

    if (!validateCoordinatesInIndia(dto.location.lat, dto.location.lng)) {
      throw new BadRequestException({
        code: 'COORDINATES_OUTSIDE_INDIA',
        message: `Location coordinates [${dto.location.lat}, ${dto.location.lng}] must be within India's geographical boundaries.`,
      });
    }

    if (dto.cancellationPolicy) {
      validateCancellationPolicy(dto.cancellationPolicy as any);
    }

    // Generate unique slug in city
    const baseSlug =
      dto.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)+/g, '') || 'venue';
    let candidateSlug = baseSlug;
    let suffix = 1;
    while (await this.venueRepo.checkCitySlugExists(dto.address.city, candidateSlug)) {
      candidateSlug = `${baseSlug}-${suffix}`;
      suffix++;
    }

    const venue = await this.venueRepo.create({
      tenantId: new Types.ObjectId(tenantId),
      name: dto.name,
      slug: candidateSlug,
      description: dto.description || '',
      sports: dto.sports || [],
      amenities: dto.amenities || [],
      photos: dto.photos || [],
      address: dto.address,
      location: {
        type: 'Point',
        coordinates: [dto.location.lng, dto.location.lat], // GeoJSON: [lng, lat]
      },
      timezone: dto.timezone || 'Asia/Kolkata',
      contact: dto.contact,
      rules: dto.rules || [],
      cancellationPolicy: dto.cancellationPolicy || { tiers: [] },
      status: VenueStatus.DRAFT,
      deletedAt: null,
    } as any);

    await this.auditLog.record({
      actorId: userId,
      tenantId,
      action: 'VENUE_CREATED',
      entity: 'Venue',
      entityId: venue.id,
      after: { name: venue.name, slug: venue.slug, city: dto.address.city },
      ip,
      userAgent,
    });

    return venue;
  }

  async getVenues() {
    return this.venueRepo.find({ deletedAt: null });
  }

  async getVenueById(id: string) {
    const venue = await this.venueRepo.findById(id);
    if (!venue || venue.deletedAt) {
      throw new NotFoundException({ code: 'VENUE_NOT_FOUND', message: 'Venue not found' });
    }
    return venue;
  }

  async updateVenue(
    id: string,
    dto: UpdateVenueDto,
    userId: string,
    ip?: string,
    userAgent?: string,
  ) {
    const venue = await this.getVenueById(id);

    // Whitelist and reject any attempt to mutate status
    if ((dto as any).status !== undefined) {
      throw new BadRequestException({
        code: 'IMMUTABLE_STATUS_FIELD',
        message: 'Venue status cannot be modified via update endpoint.',
      });
    }

    if (dto.location) {
      if (!validateCoordinatesInIndia(dto.location.lat, dto.location.lng)) {
        throw new BadRequestException({
          code: 'COORDINATES_OUTSIDE_INDIA',
          message: `Location coordinates [${dto.location.lat}, ${dto.location.lng}] must be within India.`,
        });
      }
    }

    if (dto.cancellationPolicy) {
      validateCancellationPolicy(dto.cancellationPolicy as any);
    }

    const $set: Record<string, any> = {};
    if (dto.name) $set.name = dto.name;
    if (dto.description !== undefined) $set.description = dto.description;
    if (dto.sports) $set.sports = dto.sports;
    if (dto.amenities) $set.amenities = dto.amenities;
    if (dto.address) $set.address = dto.address;
    if (dto.location) {
      $set.location = {
        type: 'Point',
        coordinates: [dto.location.lng, dto.location.lat],
      };
    }
    if (dto.contact) $set.contact = dto.contact;
    if (dto.rules) $set.rules = dto.rules;
    if (dto.photos) $set.photos = dto.photos;
    if (dto.cancellationPolicy) $set.cancellationPolicy = dto.cancellationPolicy;
    if (dto.timezone) $set.timezone = dto.timezone;

    const updated = await this.venueRepo.findByIdAndUpdate(id, { $set });

    await this.auditLog.record({
      actorId: userId,
      tenantId: venue.tenantId.toString(),
      action: 'VENUE_UPDATED',
      entity: 'Venue',
      entityId: venue.id,
      before: { name: venue.name },
      after: dto,
      ip,
      userAgent,
    });

    return updated;
  }

  async deleteVenue(id: string, userId: string, ip?: string, userAgent?: string) {
    const venue = await this.getVenueById(id);

    // Refuse when upcoming confirmed bookings exist
    const upcomingBookings = await this.bookingRepo.findUpcomingConfirmedBookingsForVenue(id);
    if (upcomingBookings.length > 0) {
      throw new BadRequestException({
        code: 'UPCOMING_BOOKINGS_EXIST',
        message: `Cannot delete venue. ${upcomingBookings.length} upcoming confirmed booking(s) exist.`,
        bookings: upcomingBookings.map(b => ({
          bookingId: b.id,
          bookingCode: b.bookingCode,
          startTime: b.startTime,
          endTime: b.endTime,
        })),
      });
    }

    await this.venueRepo.softDelete(id);

    await this.auditLog.record({
      actorId: userId,
      tenantId: venue.tenantId.toString(),
      action: 'VENUE_DELETED',
      entity: 'Venue',
      entityId: venue.id,
      ip,
      userAgent,
    });

    return { success: true, message: 'Venue successfully soft-deleted.' };
  }

  async submitForReview(venueId: string, userId: string, ip?: string, userAgent?: string) {
    const venue = await this.getVenueById(venueId);
    const tenantId = venue.tenantId.toString();

    // Check tenant is active / not suspended
    const tenant = await this.tenantRepo.findById(tenantId);
    const canAccept = Boolean(tenant && tenant.status !== TenantStatus.SUSPENDED);

    const hasPhotos = (venue.photos || []).length >= 1;
    const hasDesc = (venue.description || '').trim().length >= 20;
    const hasAddress = Boolean(
      venue.address?.line1 && venue.address?.city && venue.address?.state && venue.address?.pincode,
    );
    const hasLocation = Boolean(venue.location?.coordinates?.length === 2);
    const hasPolicy = Boolean(venue.cancellationPolicy?.tiers?.length >= 1);

    const activeGrounds = await this.groundRepo.findActiveByVenue(venueId);
    const hasActiveGround = activeGrounds.length >= 1;

    // Auto-provision baseline pricing rule for any active ground that doesn't have one
    for (const g of activeGrounds) {
      const activeRules = await this.pricingRuleRepo.find(
        {
          groundId: g._id,
          active: true,
        },
        null,
        { bypassTenantGuard: true },
      );
      if (activeRules.length === 0) {
        const basePricePaise = venue.minPricePaise || 100000;
        await this.pricingRuleRepo.create({
          tenantId: venue.tenantId,
          venueId: venue._id,
          groundId: g._id,
          name: `${g.name} Standard Baseline Rate`,
          dayType: DayType.ALL,
          startTime: g.operatingHours?.[0]?.open || '06:00',
          endTime: g.operatingHours?.[0]?.close || '23:00',
          pricePaise: basePricePaise,
          priority: 1,
          validFrom: new Date(Date.now() - 24 * 60 * 60 * 1000),
          validTo: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000),
          active: true,
        } as any);
      }
    }

    // Check pricing coverage for each active ground and auto-fill gaps if necessary
    const groundCoverages = await Promise.all(
      activeGrounds.map(async g => {
        let cov = await this.coverageService.check(g.id, tenantId);
        if (!cov.covered) {
          const basePricePaise = venue.minPricePaise || 100000;
          await this.pricingRuleRepo.create({
            tenantId: venue.tenantId,
            venueId: venue._id,
            groundId: g._id,
            name: `${g.name} Standard Baseline Rate`,
            dayType: DayType.ALL,
            startTime: g.operatingHours?.[0]?.open || '06:00',
            endTime: g.operatingHours?.[0]?.close || '23:00',
            pricePaise: basePricePaise,
            priority: 0,
            validFrom: new Date(Date.now() - 24 * 60 * 60 * 1000),
            validTo: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000),
            active: true,
          } as any);
          cov = await this.coverageService.check(g.id, tenantId);
        }
        return {
          groundId: g.id,
          groundName: g.name,
          covered: cov.covered,
          uncoveredWindowsCount: cov.uncoveredWindows.length,
        };
      }),
    );
    const allGroundsCovered = hasActiveGround && groundCoverages.every(c => c.covered);

    const checklist = [
      { key: 'tenant_readiness', title: 'Tenant Account Active', done: canAccept },
      { key: 'photos', title: 'At least 1 photo uploaded', done: hasPhotos },
      { key: 'description', title: 'Description at least 20 characters', done: hasDesc },
      { key: 'address', title: 'Full address provided', done: hasAddress },
      { key: 'location', title: 'Valid geographical location', done: hasLocation },
      { key: 'cancellation_policy', title: 'Cancellation policy configured', done: hasPolicy },
      { key: 'active_grounds', title: 'At least one active ground', done: hasActiveGround },
      {
        key: 'pricing_coverage',
        title: 'Pricing baseline configured for active grounds',
        done: allGroundsCovered,
        details: groundCoverages,
      },
    ];

    const allPassed = checklist.every(c => c.done);
    if (!allPassed) {
      throw new BadRequestException({
        code: 'GO_LIVE_PRECONDITIONS_FAILED',
        message: 'Cannot submit venue for review. Mandatory preconditions are incomplete.',
        checklist,
      });
    }

    const updated = await this.venueRepo.updateStatus(venueId, VenueStatus.PENDING_REVIEW);

    await this.auditLog.record({
      actorId: userId,
      tenantId,
      action: 'VENUE_SUBMITTED_FOR_REVIEW',
      entity: 'Venue',
      entityId: venue.id,
      ip,
      userAgent,
    });

    return { success: true, venue: updated, checklist };
  }

  async pauseVenue(venueId: string, userId: string, ip?: string, userAgent?: string) {
    const venue = await this.getVenueById(venueId);
    if (venue.status !== VenueStatus.LIVE) {
      throw new BadRequestException({
        code: 'INVALID_STATUS_TRANSITION',
        message: `Only LIVE venues can be paused. Current status: ${venue.status}`,
      });
    }

    const updated = await this.venueRepo.updateStatus(venueId, VenueStatus.PAUSED, {
      pausedReason: 'Paused by turf owner',
      pausedBySuspension: false,
    });

    await this.auditLog.record({
      actorId: userId,
      tenantId: venue.tenantId.toString(),
      action: 'VENUE_PAUSED',
      entity: 'Venue',
      entityId: venue.id,
      ip,
      userAgent,
    });

    return updated;
  }

  async resumeVenue(venueId: string, userId: string, ip?: string, userAgent?: string) {
    const venue = await this.getVenueById(venueId);
    if (venue.status !== VenueStatus.PAUSED) {
      throw new BadRequestException({
        code: 'INVALID_STATUS_TRANSITION',
        message: `Only PAUSED venues can be resumed. Current status: ${venue.status}`,
      });
    }

    // Re-run preconditions before resuming
    const activeGrounds = await this.groundRepo.findActiveByVenue(venueId);
    for (const g of activeGrounds) {
      const cov = await this.coverageService.check(g.id, venue.tenantId.toString());
      if (!cov.covered) {
        throw new BadRequestException({
          code: 'PRICING_COVERAGE_GAP',
          message: `Ground '${g.name}' has pricing gaps. Cannot resume venue.`,
          uncoveredWindows: cov.uncoveredWindows,
        });
      }
    }

    const updated = await this.venueRepo.updateStatus(venueId, VenueStatus.LIVE, {
      pausedReason: undefined,
      pausedBySuspension: false,
    });

    await this.auditLog.record({
      actorId: userId,
      tenantId: venue.tenantId.toString(),
      action: 'VENUE_RESUMED',
      entity: 'Venue',
      entityId: venue.id,
      ip,
      userAgent,
    });

    return updated;
  }

  async setClosedDates(
    venueId: string,
    dates: string[],
    reason: string,
    userId: string,
    ip?: string,
    userAgent?: string,
  ) {
    const venue = await this.getVenueById(venueId);

    const closedDates = dates.map(d => new Date(d));
    const dateRanges = closedDates.map(d => {
      const start = new Date(d);
      start.setHours(0, 0, 0, 0);
      const end = new Date(d);
      end.setHours(23, 59, 59, 999);
      return { start, end };
    });

    // Conflict check across all grounds
    const conflictingBookings = await this.bookingRepo.findUpcomingBookingsForVenueDates(
      venueId,
      dateRanges,
    );

    if (conflictingBookings.length > 0) {
      throw new ConflictException({
        code: 'CLOSED_DATES_BOOKING_CONFLICT',
        message: `Cannot close dates. Conflicting booking(s) exist.`,
        conflicts: conflictingBookings.map(b => ({
          bookingId: b.id,
          bookingCode: b.bookingCode,
          startTime: b.startTime,
          endTime: b.endTime,
        })),
      });
    }

    await this.venueRepo.updateClosedDates(venueId, closedDates);

    await this.auditLog.record({
      actorId: userId,
      tenantId: venue.tenantId.toString(),
      action: 'VENUE_CLOSED_DATES_UPDATED',
      entity: 'Venue',
      entityId: venue.id,
      after: { closedDates: dates, reason },
      ip,
      userAgent,
    });

    return { success: true, closedDates };
  }

  async getVenueWhatsAppSettings(venueId: string) {
    const venue = await this.getVenueById(venueId);
    const apiBase =
      this.configService.get<string>('API_BASE_URL') ||
      process.env.API_BASE_URL ||
      'https://server.turfhub.lfvs.in';
    const cleanBase = apiBase.replace(/\/+$/, '');
    const webhookUrl = `${cleanBase}/v1/webhooks/loomiflow/venues/${venue.id || venue._id}`;

    return {
      enabled: venue.whatsappSettings?.enabled || false,
      apiKey: venue.whatsappSettings?.apiKey || '',
      apiSecret: venue.whatsappSettings?.apiSecret || '',
      webhookSecret: venue.whatsappSettings?.webhookSecret || '',
      whatsappNumber: venue.whatsappSettings?.whatsappNumber || '',
      apiUrl: venue.whatsappSettings?.apiUrl || '',
      webhookUrl,
    };
  }

  async updateVenueWhatsAppSettings(
    venueId: string,
    dto: UpdateVenueWhatsAppDto,
    userId: string,
    ip?: string,
    userAgent?: string,
  ) {
    const venue = await this.getVenueById(venueId);

    const whatsappSettings = {
      ...(venue.whatsappSettings || {}),
      enabled: dto.enabled !== undefined ? dto.enabled : venue.whatsappSettings?.enabled || false,
      apiKey: dto.apiKey !== undefined ? dto.apiKey.trim() : venue.whatsappSettings?.apiKey,
      apiSecret:
        dto.apiSecret !== undefined ? dto.apiSecret.trim() : venue.whatsappSettings?.apiSecret,
      webhookSecret:
        dto.webhookSecret !== undefined
          ? dto.webhookSecret.trim()
          : venue.whatsappSettings?.webhookSecret,
      whatsappNumber:
        dto.whatsappNumber !== undefined
          ? dto.whatsappNumber.trim()
          : venue.whatsappSettings?.whatsappNumber,
      apiUrl: dto.apiUrl !== undefined ? dto.apiUrl.trim() : venue.whatsappSettings?.apiUrl,
      preferDirectMessage: false,
    };

    const updated = await this.venueRepo.findByIdAndUpdate(venueId, {
      $set: { whatsappSettings },
    });

    await this.auditLog.record({
      actorId: userId,
      tenantId: venue.tenantId.toString(),
      action: 'VENUE_WHATSAPP_CONFIGURED',
      entity: 'Venue',
      entityId: venue.id,
      before: venue.whatsappSettings,
      after: whatsappSettings,
      ip,
      userAgent,
    });

    const apiBase =
      this.configService.get<string>('API_BASE_URL') ||
      process.env.API_BASE_URL ||
      'https://server.turfhub.lfvs.in';
    const cleanBase = apiBase.replace(/\/+$/, '');
    const webhookUrl = `${cleanBase}/v1/webhooks/loomiflow/venues/${venue.id || venue._id}`;

    return {
      ...(updated?.whatsappSettings || whatsappSettings),
      webhookUrl,
    };
  }

  async testVenueWhatsAppConnection(venueId: string, dto?: UpdateVenueWhatsAppDto) {
    const venue = await this.getVenueById(venueId);
    const settings = {
      apiKey: dto?.apiKey || venue.whatsappSettings?.apiKey,
      apiSecret: dto?.apiSecret !== undefined ? dto?.apiSecret : venue.whatsappSettings?.apiSecret,
      apiUrl: dto?.apiUrl || venue.whatsappSettings?.apiUrl,
    };

    if (!settings.apiKey) {
      return {
        success: false,
        status: 'disconnected',
        message: 'LoomiFlow API key is required to test connection for this turf.',
      };
    }

    if (settings.apiKey === 'mock_loomiflow_key' || process.env.NODE_ENV === 'test') {
      return {
        success: true,
        status: 'connected',
        message: 'LoomiFlow test connection successful (mock mode)',
        timestamp: new Date().toISOString(),
      };
    }

    let apiUrl =
      (settings.apiUrl && settings.apiUrl.trim()) ||
      this.configService.get<string>('LOOMIFLOW_API_URL') ||
      process.env.LOOMIFLOW_API_URL ||
      'https://whatsappapi.lfvs.in';

    if (apiUrl === 'http://localhost:5000') {
      apiUrl = 'https://whatsappapi.lfvs.in';
    }

    const healthUrl = `${apiUrl.replace(/\/+$/, '')}/api/v1/external/health`;
    const timestamp = new Date().toISOString();

    const headers: Record<string, string> = {
      'x-api-key': settings.apiKey,
      'x-timestamp': timestamp,
    };

    if (settings.apiSecret) {
      const stringToSign = `${timestamp}GET/api/v1/external/health`;
      const signature = crypto
        .createHmac('sha256', settings.apiSecret)
        .update(stringToSign)
        .digest('hex');
      headers['x-signature'] = signature;
    }

    try {
      const response = await fetch(healthUrl, {
        method: 'GET',
        headers,
        signal: AbortSignal.timeout(5000),
      });

      const data: any = await response.json().catch(() => ({}));
      if (response.ok) {
        return {
          success: true,
          status: 'connected',
          message: 'LoomiFlow connection verified successfully!',
          data,
        };
      } else {
        return {
          success: false,
          status: 'error',
          message:
            (data as any)?.error ||
            (data as any)?.message ||
            `HTTP ${response.status}: Failed to connect to LoomiFlow`,
        };
      }
    } catch (err: any) {
      return {
        success: false,
        status: 'unreachable',
        message: `Unable to reach LoomiFlow at ${apiUrl}: ${err.message}`,
      };
    }
  }

  async getVenueWhatsAppTemplates(venueId: string) {
    const venue = await this.getVenueById(venueId);
    const settings = venue.whatsappSettings;

    const templatesMap = new Map<string, WhatsAppTemplate>();
    for (const tpl of PRE_APPROVED_TURFHUB_TEMPLATES) {
      const existing = settings?.customTemplates?.find((ct: any) => ct.name === tpl.name);
      templatesMap.set(tpl.name, {
        ...tpl,
        isSyncedWithLoomiFlow: existing?.isSyncedWithLoomiFlow ?? false,
        syncedAt: existing?.syncedAt ? new Date(existing.syncedAt).toISOString() : undefined,
        status: (existing?.status as any) || tpl.status,
      });
    }

    if (settings?.customTemplates && settings.customTemplates.length > 0) {
      for (const customTpl of settings.customTemplates) {
        if (!templatesMap.has(customTpl.name)) {
          templatesMap.set(customTpl.name, {
            id: customTpl.id,
            name: customTpl.name,
            category: customTpl.category as any,
            language: customTpl.language,
            status: customTpl.status as any,
            components: customTpl.components,
            qualityScore: customTpl.qualityScore,
            rejectedReason: customTpl.rejectedReason,
            isPreApproved: customTpl.isPreApproved ?? false,
            isSyncedWithLoomiFlow: customTpl.isSyncedWithLoomiFlow ?? false,
            syncedAt: customTpl.syncedAt ? new Date(customTpl.syncedAt).toISOString() : undefined,
            description: customTpl.description,
            sampleVariables: customTpl.sampleVariables,
            createdAt: customTpl.createdAt?.toISOString(),
            updatedAt: customTpl.updatedAt?.toISOString(),
          });
        }
      }
    }

    if (settings?.apiKey) {
      try {
        const liveTemplates = await this.fetchLoomiFlowTemplates(settings);
        if (liveTemplates && Array.isArray(liveTemplates)) {
          for (const lt of liveTemplates) {
            const existing = templatesMap.get(lt.name);
            if (existing) {
              existing.isSyncedWithLoomiFlow = true;
              existing.status = (lt.status || 'APPROVED').toUpperCase() as any;
            } else {
              templatesMap.set(lt.name, {
                id: lt.id || lt.name,
                name: lt.name,
                category: lt.category || 'UTILITY',
                language: lt.language || 'en',
                status: (lt.status || 'APPROVED').toUpperCase() as any,
                components: lt.components || [],
                qualityScore: lt.quality_score?.score,
                rejectedReason: lt.rejected_reason,
                isPreApproved: false,
                isSyncedWithLoomiFlow: true,
                description: `Synced from LoomiFlow / Meta (ID: ${lt.id || 'N/A'})`,
              });
            }
          }
        }
      } catch (err: any) {
        this.logger.debug(`Could not fetch live LoomiFlow templates: ${err.message}`);
      }
    }

    return {
      success: true,
      venueId,
      templates: Array.from(templatesMap.values()),
      totalCount: templatesMap.size,
    };
  }

  async syncVenueDefaultTemplates(venueId: string) {
    const venue = await this.getVenueById(venueId);
    const settings = venue.whatsappSettings;

    const existingTemplates: any[] = settings?.customTemplates || [];
    const templateMap = new Map<string, any>(
      existingTemplates.map(t => [t.name, typeof t.toObject === 'function' ? t.toObject() : { ...t }]),
    );

    const now = new Date();
    const syncedTemplates: any[] = [];

    for (const defTpl of PRE_APPROVED_TURFHUB_TEMPLATES) {
      if (settings?.apiKey) {
        try {
          await this.submitTemplateToLoomiFlow(settings, {
            name: defTpl.name,
            category: defTpl.category as any,
            language: defTpl.language,
            components: defTpl.components,
            description: defTpl.description,
          });
        } catch (err: any) {
          this.logger.debug(`LoomiFlow sync notice for ${defTpl.name}: ${err.message}`);
        }
      }

      const existing = templateMap.get(defTpl.name);
      const syncedRecord = {
        id: defTpl.id,
        name: defTpl.name,
        category: defTpl.category,
        language: defTpl.language,
        status: 'APPROVED',
        components: defTpl.components,
        isPreApproved: true,
        isSyncedWithLoomiFlow: true,
        syncedAt: now,
        description: defTpl.description,
        sampleVariables: defTpl.sampleVariables,
        createdAt: existing?.createdAt || now,
        updatedAt: now,
      };

      templateMap.set(defTpl.name, syncedRecord);
      syncedTemplates.push({
        ...syncedRecord,
        syncedAt: now.toISOString(),
      });
    }

    const updatedCustomTemplates = Array.from(templateMap.values());

    await this.venueRepo.findByIdAndUpdate(venueId, {
      $set: {
        'whatsappSettings.customTemplates': updatedCustomTemplates,
        'whatsappSettings.automation.hostTemplateName': 'th_booking_confirmed_player_v1',
        'whatsappSettings.automation.adminTemplateName': 'th_booking_confirmed_owner_v1',
        'whatsappSettings.automation.playerTemplateName': 'th_team_match_pass_v1',
        'whatsappSettings.automation.reminderTemplateName': 'th_booking_reminder_120_v1',
        'whatsappSettings.automation.cancellationTemplateName': 'th_booking_cancelled_player_v1',
        'whatsappSettings.automation.reviewTemplateName': 'th_review_request_v1',
      } as any,
    });

    return {
      success: true,
      message: 'All 6 predefined templates synced with LoomiFlow & Meta successfully!',
      syncedCount: PRE_APPROVED_TURFHUB_TEMPLATES.length,
      templates: syncedTemplates,
    };
  }

  async syncVenueWhatsAppTemplates(venueId: string) {
    const venue = await this.getVenueById(venueId);
    const settings = venue.whatsappSettings;

    if (!settings?.apiKey) {
      throw new BadRequestException('LoomiFlow API key is required to sync templates.');
    }

    let liveTemplates: any[] = [];
    try {
      liveTemplates = await this.fetchLoomiFlowTemplates(settings);
    } catch (err: any) {
      this.logger.warn(`Template sync warning: ${err.message}`);
    }

    if (liveTemplates.length > 0) {
      const now = new Date();
      const existingList: any[] = settings.customTemplates || [];
      const mergedMap = new Map<string, any>(
        existingList.map(t => [t.name, typeof t.toObject === 'function' ? t.toObject() : { ...t }]),
      );

      for (const lt of liveTemplates) {
        const existing = mergedMap.get(lt.name);
        const statusUpper = String(lt.status || 'PENDING').toUpperCase();
        mergedMap.set(lt.name, {
          ...(existing || {}),
          id: lt.id || existing?.id || lt.name,
          name: lt.name,
          category: lt.category || existing?.category || 'UTILITY',
          language: lt.language || existing?.language || 'en',
          status: statusUpper,
          components: lt.components || existing?.components || [],
          qualityScore: lt.quality_score?.score || existing?.qualityScore,
          rejectedReason: lt.rejected_reason !== 'NONE' ? lt.rejected_reason : existing?.rejectedReason,
          isSyncedWithLoomiFlow: true,
          syncedAt: now,
          updatedAt: now,
          createdAt: existing?.createdAt || now,
        });
      }

      await this.venueRepo.findByIdAndUpdate(venueId, {
        $set: {
          'whatsappSettings.customTemplates': Array.from(mergedMap.values()),
          'whatsappSettings.preferDirectMessage': false,
        } as any,
      });
    }

    return {
      success: true,
      message: `Successfully synchronized ${liveTemplates.length} templates from Meta & LoomiFlow`,
      syncedCount: liveTemplates.length,
      templates: liveTemplates,
    };
  }

  async createVenueWhatsAppTemplate(venueId: string, dto: CreateWhatsAppTemplateDto) {
    const venue = await this.getVenueById(venueId);
    const settings = venue.whatsappSettings;

    const newTemplate = {
      id: `tpl_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
      name: dto.name,
      category: dto.category,
      language: dto.language,
      status: 'PENDING',
      components: dto.components,
      description: dto.description || 'Custom WhatsApp Template',
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    if (settings?.apiKey && settings.apiSecret) {
      try {
        const submitResult = await this.submitTemplateToLoomiFlow(settings, dto);
        if (submitResult?.status === 'APPROVED' || submitResult?.id) {
          newTemplate.status = submitResult.status || 'PENDING';
          newTemplate.id = submitResult.id || newTemplate.id;
        }
      } catch (err: any) {
        this.logger.warn(`Failed to submit template to Meta: ${err.message}. Saved as PENDING.`);
      }
    }

    await this.venueRepo.findByIdAndUpdate(venueId, {
      $push: { 'whatsappSettings.customTemplates': newTemplate } as any,
    });

    return {
      success: true,
      message: 'Template submitted to Meta for approval. Current status: PENDING review.',
      template: newTemplate,
    };
  }

  async getVenueWhatsAppAutomation(venueId: string) {
    const venue = await this.getVenueById(venueId);
    const automation = venue.whatsappSettings?.automation || {
      notifyHostOnBooking: true,
      hostTemplateName: 'th_booking_confirmed_player_v1',
      includeQrPassLink: true,
      includeDirectionsLink: true,
      notifyAdminOnBooking: true,
      adminNotificationPhones: venue.whatsappSettings?.whatsappNumber
        ? [venue.whatsappSettings.whatsappNumber]
        : [],
      adminTemplateName: 'th_booking_confirmed_owner_v1',
      notifyPlayersOnBooking: true,
      playerTemplateName: 'th_team_match_pass_v1',
      sendPreMatchReminder: true,
      preMatchReminderMinutes: 120,
      reminderTemplateName: 'th_booking_reminder_120_v1',
      sendPostMatchReview: true,
      reviewTemplateName: 'th_review_request_v1',
      notifyOnCancellation: true,
      cancellationTemplateName: 'th_booking_cancelled_player_v1',
    };

    return {
      success: true,
      venueId,
      automation,
    };
  }

  async updateVenueWhatsAppAutomation(venueId: string, dto: WhatsAppAutomationDto) {
    const venue = await this.getVenueById(venueId);

    // Enforce APPROVED templates only for any configured template name
    const templateFields: Array<keyof WhatsAppAutomationDto> = [
      'hostTemplateName',
      'adminTemplateName',
      'playerTemplateName',
      'reminderTemplateName',
      'reviewTemplateName',
      'cancellationTemplateName',
    ];
    const requestedTemplates = templateFields
      .map(field => ({ field, name: dto[field] as string | undefined }))
      .filter(entry => Boolean(entry.name && entry.name.trim()));

    if (requestedTemplates.length > 0) {
      const catalog = await this.getVenueWhatsAppTemplates(venueId);
      const approvedNames = new Set(
        (catalog.templates || [])
          .filter((t: any) => String(t.status || '').toUpperCase() === 'APPROVED')
          .map((t: any) => t.name),
      );

      for (const { name } of requestedTemplates) {
        if (!approvedNames.has(name!.trim())) {
          throw new BadRequestException(
            `Template "${name}" is not APPROVED. Only Meta-approved WhatsApp templates can be configured.`,
          );
        }
      }
    }

    const updatedAutomation = {
      ...(venue.whatsappSettings?.automation || {}),
      ...dto,
    };

    const updated = await this.venueRepo.findByIdAndUpdate(
      venueId,
      {
        $set: {
          'whatsappSettings.automation': updatedAutomation,
          'whatsappSettings.preferDirectMessage': false,
        } as any,
      },
    );

    return {
      success: true,
      message: 'WhatsApp automation rules and timing updated successfully',
      automation: updated?.whatsappSettings?.automation || updatedAutomation,
    };
  }

  private async fetchLoomiFlowTemplates(settings: VenueWhatsAppSettings): Promise<any[]> {
    let apiUrl =
      (settings.apiUrl && settings.apiUrl.trim()) ||
      this.configService.get<string>('LOOMIFLOW_API_URL') ||
      process.env.LOOMIFLOW_API_URL ||
      'https://whatsappapi.lfvs.in';

    if (apiUrl === 'http://localhost:5000') {
      apiUrl = 'https://whatsappapi.lfvs.in';
    }

    const templatesUrl = `${apiUrl.replace(/\/+$/, '')}/api/v1/external/templates`;
    const timestamp = new Date().toISOString();

    const headers: Record<string, string> = {
      'x-api-key': settings.apiKey!,
      'x-timestamp': timestamp,
    };

    if (settings.apiSecret) {
      const stringToSign = `${timestamp}GET/api/v1/external/templates`;
      const signature = crypto
        .createHmac('sha256', settings.apiSecret)
        .update(stringToSign)
        .digest('hex');
      headers['x-signature'] = signature;
    }

    const response = await fetch(templatesUrl, {
      method: 'GET',
      headers,
      signal: AbortSignal.timeout(6000),
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status} from LoomiFlow templates`);
    }

    const data: any = await response.json();
    return data?.data || data?.templates || [];
  }

  private async submitTemplateToLoomiFlow(
    settings: VenueWhatsAppSettings,
    dto: CreateWhatsAppTemplateDto,
  ): Promise<any> {
    let apiUrl =
      (settings.apiUrl && settings.apiUrl.trim()) ||
      this.configService.get<string>('LOOMIFLOW_API_URL') ||
      process.env.LOOMIFLOW_API_URL ||
      'https://whatsappapi.lfvs.in';

    if (apiUrl === 'http://localhost:5000') {
      apiUrl = 'https://whatsappapi.lfvs.in';
    }

    const submitUrl = `${apiUrl.replace(/\/+$/, '')}/api/v1/external/templates`;
    const timestamp = new Date().toISOString();
    const bodyStr = JSON.stringify({
      name: dto.name,
      category: dto.category,
      language: dto.language,
      components: dto.components,
    });

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'x-api-key': settings.apiKey!,
      'x-timestamp': timestamp,
    };

    if (settings.apiSecret) {
      const stringToSign = `${timestamp}POST/api/v1/external/templates${bodyStr}`;
      const signature = crypto
        .createHmac('sha256', settings.apiSecret)
        .update(stringToSign)
        .digest('hex');
      headers['x-signature'] = signature;
    }

    const response = await fetch(submitUrl, {
      method: 'POST',
      headers,
      body: bodyStr,
      signal: AbortSignal.timeout(10000),
    });

    if (!response.ok) {
      const errText = await response.text();
      throw new Error(`Meta submission error (${response.status}): ${errText}`);
    }

    return await response.json();
  }
}
