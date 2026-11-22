import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import mongoose from 'mongoose';
import { setupTestDb, teardownTestDb } from './test-db.helper';
import { PublicVenueService } from '../src/modules/venues/services/public-venue.service';
import { RedisService } from '../src/database/redis.service';
import { Venue, VenueSchema } from '../src/modules/venues/schemas/venue.schema';
import { Ground, GroundSchema } from '../src/modules/venues/schemas/ground.schema';
import { Tenant, TenantSchema } from '../src/modules/tenants/schemas/tenant.schema';
import { ConfigService } from '@nestjs/config';
import { VenueStatus, TenantStatus, SportType, GroundStatus, BusinessType } from '@turfhub/shared';

describe('Public Venues Search, Privacy & Discovery Tests', () => {
  let publicService: PublicVenueService;
  let venueModel: mongoose.Model<any>;
  let groundModel: mongoose.Model<any>;
  let tenantModel: mongoose.Model<any>;
  let redisService: RedisService;

  beforeAll(async () => {
    await setupTestDb();
    venueModel = mongoose.model(Venue.name, VenueSchema);
    groundModel = mongoose.model(Ground.name, GroundSchema);
    tenantModel = mongoose.model(Tenant.name, TenantSchema);

    const configService = new ConfigService();
    redisService = new RedisService(configService);

    publicService = new PublicVenueService(
      venueModel as any,
      groundModel as any,
      tenantModel as any,
      redisService,
    );
  });

  afterAll(async () => {
    await teardownTestDb();
  });

  it('filters strictly to LIVE venues of ACTIVE tenants, calculates geo distance, and returns lean public DTO', async () => {
    // 1. Create Active Tenant
    const activeOwnerId = new mongoose.Types.ObjectId();
    const activeTenant = await tenantModel.create({
      ownerUserId: activeOwnerId,
      businessName: 'Active Sports Corp',
      businessType: BusinessType.PROPRIETORSHIP,
      slug: `active-corp-${Date.now()}`,
      contactPhone: '+919876543210',
      contactEmail: 'corp@example.com',
      status: TenantStatus.ACTIVE,
      address: { city: 'Bhopal', state: 'MP' },
      agreement: { version: '1.0', acceptedAt: new Date(), acceptedByUserId: activeOwnerId },
    });

    // 2. Create Suspended Tenant
    const suspendedOwnerId = new mongoose.Types.ObjectId();
    const suspendedTenant = await tenantModel.create({
      ownerUserId: suspendedOwnerId,
      businessName: 'Suspended Corp',
      businessType: BusinessType.PROPRIETORSHIP,
      slug: `suspended-corp-${Date.now()}`,
      contactPhone: '+919876543211',
      contactEmail: 'suspended@example.com',
      status: TenantStatus.SUSPENDED,
      address: { city: 'Bhopal', state: 'MP' },
      agreement: { version: '1.0', acceptedAt: new Date(), acceptedByUserId: suspendedOwnerId },
    });

    const testCity = `BhopalTest_${Date.now()}`;

    // Venue A: Under Active Tenant, LIVE status (in Bhopal, ~2 km from search center 23.2500, 77.4100)
    const venueA = await venueModel.create({
      tenantId: activeTenant._id,
      name: 'Bhopal Central Arena',
      slug: `bhopal-central-${Date.now()}`,
      description: 'Public football and cricket turf located in the heart of Bhopal.',
      status: VenueStatus.LIVE,
      sports: [SportType.FOOTBALL, SportType.CRICKET],
      amenities: ['PARKING', 'CHANGING_ROOMS'],
      photos: ['https://s3.local/bhopal-cover.jpg', 'https://s3.local/bhopal-pitch.jpg'],
      address: { line1: 'Arera Hills', city: testCity, state: 'MP', pincode: '462011' },
      location: { type: 'Point', coordinates: [77.4126, 23.2599] },
      contact: '+919876543210',
      minPricePaise: 120000,
      rating: { avg: 4.8, count: 24 },
    });

    // Venue B: Under Active Tenant, but DRAFT status -> MUST NOT APPEAR
    await venueModel.create({
      tenantId: activeTenant._id,
      name: 'Bhopal Draft Arena',
      slug: `bhopal-draft-${Date.now()}`,
      status: VenueStatus.DRAFT,
      sports: [SportType.FOOTBALL],
      address: { line1: 'Arera Hills', city: testCity, state: 'MP', pincode: '462011' },
      location: { type: 'Point', coordinates: [77.4126, 23.2599] },
      contact: '+919876543210',
    });

    // Venue C: Under Suspended Tenant, LIVE status -> MUST NOT APPEAR
    await venueModel.create({
      tenantId: suspendedTenant._id,
      name: 'Suspended Live Venue',
      slug: `suspended-live-${Date.now()}`,
      status: VenueStatus.LIVE,
      sports: [SportType.FOOTBALL],
      address: { line1: 'Arera Hills', city: testCity, state: 'MP', pincode: '462011' },
      location: { type: 'Point', coordinates: [77.4126, 23.2599] },
      contact: '+919876543210',
    });

    // Execute geo search around Bhopal (23.2500, 77.4100)
    const result = await publicService.searchVenues({
      city: testCity,
      sport: SportType.FOOTBALL,
      lat: 23.25,
      lng: 77.41,
      radiusKm: 15,
      sort: 'distance',
    });

    // Only Venue A should be returned
    expect(result.items.length).toBe(1);
    const item = result.items[0]!;

    expect(item.id).toBe(venueA.id);
    expect(item.name).toBe('Bhopal Central Arena');
    expect(item.coverUrl).toBe('https://s3.local/bhopal-cover.jpg');
    expect(item.distanceMeters).toBeGreaterThan(0);
    expect(item.minPricePaise).toBe(120000);

    // ZERO LEAKAGE OF PRIVATE TENANT / INTERNAL DATA
    const rawKeys = Object.keys(item);
    expect(rawKeys).not.toContain('tenantId');
    expect(rawKeys).not.toContain('kyc');
    expect(rawKeys).not.toContain('bankAccount');
    expect(rawKeys).not.toContain('commission');
    expect(rawKeys).not.toContain('razorpay');
    expect(rawKeys).not.toContain('deletedAt');
  });

  it('returns public venue details including grounds and pricing summary by slug', async () => {
    const detailOwnerId = new mongoose.Types.ObjectId();
    const tenant = await tenantModel.create({
      ownerUserId: detailOwnerId,
      businessName: 'Detail Corp',
      businessType: BusinessType.PROPRIETORSHIP,
      slug: `detail-corp-${Date.now()}`,
      contactPhone: '+919876543210',
      contactEmail: 'detail@example.com',
      status: TenantStatus.ACTIVE,
      address: { city: 'Indore', state: 'MP' },
      agreement: { version: '1.0', acceptedAt: new Date(), acceptedByUserId: detailOwnerId },
    });

    const slug = `detail-venue-${Date.now()}`;
    const venue = await venueModel.create({
      tenantId: tenant._id,
      name: 'Detail Venue',
      slug,
      description: 'Detail venue description for public presentation.',
      status: VenueStatus.LIVE,
      sports: [SportType.CRICKET],
      amenities: ['LIGHTS'],
      address: { line1: 'Main Rd', city: 'Indore', state: 'MP', pincode: '452001' },
      location: { type: 'Point', coordinates: [75.8577, 22.7196] },
      contact: '+919876543210',
      minPricePaise: 150000,
      priceRange: { minPaise: 150000, maxPaise: 250000 },
    });

    await groundModel.create({
      tenantId: tenant._id,
      venueId: venue._id,
      name: 'Main Ground',
      sport: SportType.CRICKET,
      sizeLabel: 'Full Ground',
      surface: 'Turf',
      capacity: 22,
      slotDurationMinutes: 60,
      operatingHours: [{ dayOfWeek: 0, open: '06:00', close: '22:00' }],
      status: GroundStatus.ACTIVE,
    });

    const detail = await publicService.getVenueBySlug(slug);

    expect(detail.id).toBe(venue.id);
    expect(detail.name).toBe('Detail Venue');
    expect(detail.pricing.fromPricePaise).toBe(150000);
    expect(detail.grounds.length).toBe(1);
    expect(detail.grounds[0].name).toBe('Main Ground');

    // Ensure private fields are NOT present
    expect((detail as any).tenantId).toBeUndefined();
    expect((detail as any).kyc).toBeUndefined();
    expect((detail as any).bankAccount).toBeUndefined();
  });
});
