import * as fs from 'fs';
import * as path from 'path';
import mongoose from 'mongoose';
import { addDays } from 'date-fns';
import { format, fromZonedTime, toZonedTime } from 'date-fns-tz';
import {
  BusinessType,
  DayType,
  DEFAULT_COMMISSION_BPS,
  DEFAULT_TIMEZONE,
  GatewayFeePolicy,
  GroundStatus,
  KycStatus,
  RazorpayOnboardingStatus,
  SettlementMode,
  SlotStatus,
  SportType,
  TenantRole,
  TenantStatus,
  UserRole,
  UserStatus,
  VenueStatus,
} from '@turfhub/shared';
import { systemContext } from '../common/tenant/tenant-context';

// Schemas
import { UserSchema } from '../modules/users/schemas/user.schema';
import { TenantSchema } from '../modules/tenants/schemas/tenant.schema';
import { VenueSchema } from '../modules/venues/schemas/venue.schema';
import { GroundSchema } from '../modules/venues/schemas/ground.schema';
import { PricingRuleSchema } from '../modules/pricing/schemas/pricing-rule.schema';
import { SlotSchema } from '../modules/availability/schemas/slot.schema';

function loadEnv() {
  const envPath = path.resolve(__dirname, '../../.env');
  if (fs.existsSync(envPath)) {
    const lines = fs.readFileSync(envPath, 'utf-8').split('\n');
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const [key, ...rest] = trimmed.split('=');
      if (key && rest.length) {
        const val = rest
          .join('=')
          .trim()
          .replace(/^["']|["']$/g, '');
        if (!process.env[key]) {
          process.env[key] = val;
        }
      }
    }
  }
}

loadEnv();

async function seed() {
  await systemContext(async () => {
    const mongoUri = process.env.MONGO_URI || 'mongodb://localhost:27017/turfhub?replicaSet=rs0';
    console.log(`Connecting to MongoDB for seeding: ${mongoUri.replace(/:([^@]+)@/, ':****@')}`);

    await mongoose.connect(mongoUri, {
      dbName: process.env.MONGO_DB_NAME || 'turfhub',
    });

    const UserModel = mongoose.model('User', UserSchema);
    const TenantModel = mongoose.model('Tenant', TenantSchema);
    const VenueModel = mongoose.model('Venue', VenueSchema);
    const GroundModel = mongoose.model('Ground', GroundSchema);
    const PricingRuleModel = mongoose.model('PricingRule', PricingRuleSchema);
    const SlotModel = mongoose.model('Slot', SlotSchema);

    console.log('🧹 Cleaning existing seed collections...');
    await Promise.all([
      UserModel.deleteMany({}),
      TenantModel.deleteMany({}),
      VenueModel.deleteMany({}),
      GroundModel.deleteMany({}),
      PricingRuleModel.deleteMany({}),
      SlotModel.deleteMany({}),
    ]);

    // 1. Super Admin
    console.log('👤 Seeding Super Admin...');
    const [adminUser] = await UserModel.create([
      {
        firebaseUid: 'admin_firebase_super_uid',
        phone: '+919999999999',
        email: 'admin@turfhub.in',
        name: 'Super Admin',
        roles: [UserRole.ADMIN],
        status: UserStatus.ACTIVE,
      },
    ]);

    // 2. Players
    console.log('⚽ Seeding Players...');
    const [player1, player2, player3] = await UserModel.create([
      {
        firebaseUid: 'player_rahul_uid',
        phone: '+919876543210',
        email: 'rahul.sharma@example.com',
        name: 'Rahul Sharma',
        roles: [UserRole.PLAYER],
        status: UserStatus.ACTIVE,
      },
      {
        firebaseUid: 'player_amit_uid',
        phone: '+919876543211',
        email: 'amit.kumar@example.com',
        name: 'Amit Kumar',
        roles: [UserRole.PLAYER],
        status: UserStatus.ACTIVE,
      },
      {
        firebaseUid: 'player_priya_uid',
        phone: '+919876543212',
        email: 'priya.patel@example.com',
        name: 'Priya Patel',
        roles: [UserRole.PLAYER],
        status: UserStatus.ACTIVE,
      },
    ]);

    // 3. Owners & Tenants across MP (Bhopal, Indore, Betul)
    console.log('🏢 Seeding 3 Tenants across MP (Bhopal, Indore, Betul)...');
    const [ownerBhopal, ownerIndore, ownerBetul] = await UserModel.create([
      {
        firebaseUid: 'owner_bhopal_uid',
        phone: '+919826011111',
        email: 'owner.bhopal@turfhub.in',
        name: 'Vikram Rajput',
        roles: [UserRole.OWNER],
        status: UserStatus.ACTIVE,
      },
      {
        firebaseUid: 'owner_indore_uid',
        phone: '+919827022222',
        email: 'owner.indore@turfhub.in',
        name: 'Anand Agrawal',
        roles: [UserRole.OWNER],
        status: UserStatus.ACTIVE,
      },
      {
        firebaseUid: 'owner_betul_uid',
        phone: '+919828033333',
        email: 'owner.betul@turfhub.in',
        name: 'Rajesh Malviya',
        roles: [UserRole.OWNER],
        status: UserStatus.ACTIVE,
      },
    ]);

    const [tenantBhopal, tenantIndore, tenantBetul] = await TenantModel.create([
      {
        ownerUserId: ownerBhopal!._id,
        businessName: 'Central MP Sports Infra LLP',
        businessType: BusinessType.LLP,
        slug: 'central-mp-sports',
        contactPhone: '+919826011111',
        contactEmail: 'contact@centralmpsports.in',
        address: {
          line1: 'Arera Colony',
          city: 'Bhopal',
          state: 'Madhya Pradesh',
          pincode: '462016',
        },
        agreement: {
          version: '1.0',
          acceptedAt: new Date(),
          acceptedByUserId: ownerBhopal!._id,
          ip: '127.0.0.1',
        },
        commissionBps: DEFAULT_COMMISSION_BPS,
        gatewayFeePolicy: GatewayFeePolicy.OWNER_BEARS,
        settlementMode: SettlementMode.AFTER_SLOT,
        status: TenantStatus.ACTIVE,
        kyc: {
          status: KycStatus.VERIFIED,
          panLast4: '4321',
          gstin: '23ABCDE1234F1Z5',
          bankAccountLast4: '9876',
          documents: [],
        },
        razorpay: {
          linkedAccountId: 'acc_bhopal_linked_1',
          onboardingStatus: RazorpayOnboardingStatus.ACTIVATED,
          activatedAt: new Date(),
        },
      },
      {
        ownerUserId: ownerIndore!._id,
        businessName: 'Malwa Sports & Recreation Pvt Ltd',
        businessType: BusinessType.PRIVATE_LIMITED,
        slug: 'malwa-sports-rec',
        contactPhone: '+919827022222',
        contactEmail: 'contact@malwasports.in',
        address: {
          line1: 'Vijay Nagar',
          city: 'Indore',
          state: 'Madhya Pradesh',
          pincode: '452010',
        },
        agreement: {
          version: '1.0',
          acceptedAt: new Date(),
          acceptedByUserId: ownerIndore!._id,
          ip: '127.0.0.1',
        },
        commissionBps: DEFAULT_COMMISSION_BPS,
        gatewayFeePolicy: GatewayFeePolicy.OWNER_BEARS,
        settlementMode: SettlementMode.AFTER_SLOT,
        status: TenantStatus.ACTIVE,
        kyc: {
          status: KycStatus.VERIFIED,
          panLast4: '8765',
          gstin: '23FGHIJ5678K1Z2',
          bankAccountLast4: '5432',
          documents: [],
        },
        razorpay: {
          linkedAccountId: 'acc_indore_linked_2',
          onboardingStatus: RazorpayOnboardingStatus.ACTIVATED,
          activatedAt: new Date(),
        },
      },
      {
        ownerUserId: ownerBetul!._id,
        businessName: 'Satpura Sports Arena',
        businessType: BusinessType.PROPRIETORSHIP,
        slug: 'satpura-sports-betul',
        contactPhone: '+919828033333',
        contactEmail: 'contact@satpurasports.in',
        address: {
          line1: 'Kothi Bazar',
          city: 'Betul',
          state: 'Madhya Pradesh',
          pincode: '460001',
        },
        agreement: {
          version: '1.0',
          acceptedAt: new Date(),
          acceptedByUserId: ownerBetul!._id,
          ip: '127.0.0.1',
        },
        commissionBps: DEFAULT_COMMISSION_BPS,
        gatewayFeePolicy: GatewayFeePolicy.OWNER_BEARS,
        settlementMode: SettlementMode.AFTER_SLOT,
        status: TenantStatus.ACTIVE,
        kyc: {
          status: KycStatus.VERIFIED,
          panLast4: '1122',
          gstin: '23KLMNO9988P1Z9',
          bankAccountLast4: '1234',
          documents: [],
        },
        razorpay: {
          linkedAccountId: 'acc_betul_linked_3',
          onboardingStatus: RazorpayOnboardingStatus.ACTIVATED,
          activatedAt: new Date(),
        },
      },
    ]);

    // Attach memberships
    await Promise.all([
      UserModel.updateOne(
        { _id: ownerBhopal!._id },
        { $push: { memberships: { tenantId: tenantBhopal!._id, role: TenantRole.OWNER } } },
      ),
      UserModel.updateOne(
        { _id: ownerIndore!._id },
        { $push: { memberships: { tenantId: tenantIndore!._id, role: TenantRole.OWNER } } },
      ),
      UserModel.updateOne(
        { _id: ownerBetul!._id },
        { $push: { memberships: { tenantId: tenantBetul!._id, role: TenantRole.OWNER } } },
      ),
    ]);

    // 4. Create 8 Realistic Venues in Bhopal, Indore, Betul
    console.log(
      '🏟️ Seeding 8 Venues in Bhopal, Indore, Betul with Football, Cricket, Pickleball...',
    );
    const cancellationModerate = {
      tiers: [
        { hoursBeforeStart: 24, refundPercent: 100 },
        { hoursBeforeStart: 6, refundPercent: 50 },
      ],
    };

    const cancellationFlexible = {
      tiers: [
        { hoursBeforeStart: 12, refundPercent: 100 },
        { hoursBeforeStart: 2, refundPercent: 75 },
      ],
    };

    const [v1, v2, v3, v4, v5, v6, v7, v8] = await VenueModel.create([
      // Bhopal Venues (3)
      {
        tenantId: tenantBhopal!._id,
        name: 'Bhopal Striker Arena',
        slug: 'bhopal-striker-arena',
        description:
          'Bhopal’s premiere overnight sports hub featuring floodlit FIFA-grade 5-a-side football turf and box cricket arena.',
        sports: [SportType.FOOTBALL, SportType.CRICKET],
        amenities: ['FLOODLIGHTS', 'PARKING', 'CHANGING_ROOMS', 'DRINKING_WATER', 'CAFETERIA'],
        photos: [
          'https://images.unsplash.com/photo-1529900241454-e69c0d603e87',
          'https://images.unsplash.com/photo-1508098682722-e99c43a406b2',
        ],
        address: {
          line1: 'E-7, Arera Colony',
          line2: 'Near 10 No. Market',
          city: 'Bhopal',
          state: 'Madhya Pradesh',
          pincode: '462016',
        },
        location: { type: 'Point', coordinates: [77.4284, 23.2156] }, // lat 23.2156, lng 77.4284
        timezone: DEFAULT_TIMEZONE,
        contact: '+919826011111',
        rules: ['Rubber studs or flat turf shoes only', 'No smoking or alcohol on arena premises'],
        cancellationPolicy: cancellationModerate,
        rating: { avg: 4.8, count: 86 },
        minPricePaise: 120000,
        priceRange: { minPaise: 120000, maxPaise: 180000 },
        status: VenueStatus.LIVE,
      },
      {
        tenantId: tenantBhopal!._id,
        name: 'Lake City Sports Club',
        slug: 'lake-city-sports-club',
        description:
          'Picturesque sporting complex by the Upper Lake with high-bounce pickleball courts and box cricket.',
        sports: [SportType.PICKLEBALL, SportType.CRICKET],
        amenities: ['FLOODLIGHTS', 'PARKING', 'EQUIPMENT_RENTAL', 'FIRST_AID', 'SEATING_GALLERY'],
        photos: [
          'https://images.unsplash.com/photo-1622163642998-1ea32b0bbc67',
          'https://images.unsplash.com/photo-1574629810360-7efbbe195018',
        ],
        address: {
          line1: 'VIP Road',
          line2: 'Khanugaon Lake View',
          city: 'Bhopal',
          state: 'Madhya Pradesh',
          pincode: '462001',
        },
        location: { type: 'Point', coordinates: [77.3688, 23.2625] },
        timezone: DEFAULT_TIMEZONE,
        contact: '+919826011112',
        rules: [
          'Non-marking shoes mandatory for pickleball',
          'Paddle rentals available at front desk',
        ],
        cancellationPolicy: cancellationFlexible,
        rating: { avg: 4.9, count: 54 },
        minPricePaise: 80000,
        priceRange: { minPaise: 80000, maxPaise: 140000 },
        status: VenueStatus.LIVE,
      },
      {
        tenantId: tenantBhopal!._id,
        name: 'Kolar Turf Complex',
        slug: 'kolar-turf-complex',
        description:
          'Large multi-sport arena offering 7-a-side football turf and twin pickleball courts in South Bhopal.',
        sports: [SportType.FOOTBALL, SportType.PICKLEBALL],
        amenities: ['FLOODLIGHTS', 'PARKING', 'SHOWERS', 'DRINKING_WATER'],
        photos: ['https://images.unsplash.com/photo-1575361204480-aadea25e6e68'],
        address: {
          line1: 'Kolar Road',
          line2: 'Near Chunabhatti Square',
          city: 'Bhopal',
          state: 'Madhya Pradesh',
          pincode: '462042',
        },
        location: { type: 'Point', coordinates: [77.419, 23.167] },
        timezone: DEFAULT_TIMEZONE,
        contact: '+919826011113',
        rules: ['Advance booking required', 'Reporting time: 10 mins prior to slot'],
        cancellationPolicy: cancellationModerate,
        rating: { avg: 4.6, count: 42 },
        minPricePaise: 70000,
        priceRange: { minPaise: 70000, maxPaise: 200000 },
        status: VenueStatus.LIVE,
      },

      // Indore Venues (3)
      {
        tenantId: tenantIndore!._id,
        name: 'Indore Champions Turf',
        slug: 'indore-champions-turf',
        description:
          'Prime Vijay Nagar destination for late-night football matches and tournament-grade pickleball action.',
        sports: [SportType.FOOTBALL, SportType.PICKLEBALL],
        amenities: [
          'FLOODLIGHTS',
          'PARKING',
          'AIR_CONDITIONED_WAITING',
          'BEVERAGES',
          'CHANGING_ROOMS',
        ],
        photos: ['https://images.unsplash.com/photo-1529900241454-e69c0d603e87'],
        address: {
          line1: 'Scheme 54, PU-4',
          line2: 'Behind C21 Mall',
          city: 'Indore',
          state: 'Madhya Pradesh',
          pincode: '452010',
        },
        location: { type: 'Point', coordinates: [75.8953, 22.7533] }, // lat 22.7533, lng 75.8953
        timezone: DEFAULT_TIMEZONE,
        contact: '+919827022221',
        rules: ['Overnight bookings must carry Govt ID', 'Outside catering allowed on lawn only'],
        cancellationPolicy: cancellationModerate,
        rating: { avg: 4.9, count: 118 },
        minPricePaise: 90000,
        priceRange: { minPaise: 90000, maxPaise: 180000 },
        status: VenueStatus.LIVE,
      },
      {
        tenantId: tenantIndore!._id,
        name: 'Malwa Box Cricket & Turf',
        slug: 'malwa-box-cricket-turf',
        description:
          'High-energy box cricket hub with netted boundaries, electronic scoreboard, and dual pickleball courts.',
        sports: [SportType.CRICKET, SportType.PICKLEBALL],
        amenities: ['FLOODLIGHTS', 'SCOREBOARD', 'PARKING', 'DRINKING_WATER'],
        photos: ['https://images.unsplash.com/photo-1540747913346-19e32dc3e97e'],
        address: {
          line1: 'Bhawarkua Main Road',
          line2: 'Opposite Holkar Science College',
          city: 'Indore',
          state: 'Madhya Pradesh',
          pincode: '452001',
        },
        location: { type: 'Point', coordinates: [75.8656, 22.6926] },
        timezone: DEFAULT_TIMEZONE,
        contact: '+919827022222',
        rules: [
          'Tennis ball cricket only; leather ball prohibited',
          'Proper athletic shoes mandatory',
        ],
        cancellationPolicy: cancellationModerate,
        rating: { avg: 4.7, count: 75 },
        minPricePaise: 80000,
        priceRange: { minPaise: 80000, maxPaise: 150000 },
        status: VenueStatus.LIVE,
      },
      {
        tenantId: tenantIndore!._id,
        name: 'Super Corridor Sports Park',
        slug: 'super-corridor-sports-park',
        description:
          'Sprawling athletic facility along Indore’s Super Corridor with FIFA-certified football pitch and twin pickleball courts.',
        sports: [SportType.FOOTBALL, SportType.PICKLEBALL],
        amenities: ['FLOODLIGHTS', 'PARKING', 'WIFI', 'FIRST_AID', 'CAFETERIA'],
        photos: ['https://images.unsplash.com/photo-1551958219-acbc608c6377'],
        address: {
          line1: 'Super Corridor',
          line2: 'Near TCS Campus',
          city: 'Indore',
          state: 'Madhya Pradesh',
          pincode: '452005',
        },
        location: { type: 'Point', coordinates: [75.8234, 22.7667] },
        timezone: DEFAULT_TIMEZONE,
        contact: '+919827022223',
        rules: ['No chewing gum or food inside court enclosures'],
        cancellationPolicy: cancellationFlexible,
        rating: { avg: 4.8, count: 62 },
        minPricePaise: 90000,
        priceRange: { minPaise: 90000, maxPaise: 200000 },
        status: VenueStatus.LIVE,
      },

      // Betul Venues (2)
      {
        tenantId: tenantBetul!._id,
        name: 'Betul Turf & Play',
        slug: 'betul-turf-and-play',
        description:
          'First high-density artificial turf in Betul district supporting night football matches and box cricket leagues.',
        sports: [SportType.FOOTBALL, SportType.CRICKET],
        amenities: ['FLOODLIGHTS', 'PARKING', 'DRINKING_WATER', 'SEATING_GALLERY'],
        photos: ['https://images.unsplash.com/photo-1529900241454-e69c0d603e87'],
        address: {
          line1: 'Kothi Bazar Road',
          line2: 'Near Old Bus Stand',
          city: 'Betul',
          state: 'Madhya Pradesh',
          pincode: '460001',
        },
        location: { type: 'Point', coordinates: [77.9022, 21.9042] }, // lat 21.9042, lng 77.9022
        timezone: DEFAULT_TIMEZONE,
        contact: '+919828033331',
        rules: ['Strictly sports shoes only', 'Smoking or gutkha prohibited on premises'],
        cancellationPolicy: cancellationModerate,
        rating: { avg: 4.7, count: 38 },
        minPricePaise: 100000,
        priceRange: { minPaise: 100000, maxPaise: 140000 },
        status: VenueStatus.LIVE,
      },
      {
        tenantId: tenantBetul!._id,
        name: 'Satpura Sports Arena',
        slug: 'satpura-sports-arena-betul',
        description:
          'Modern sports venue in Ganj Betul offering Box Cricket and dedicated Pickleball court.',
        sports: [SportType.CRICKET, SportType.PICKLEBALL],
        amenities: ['FLOODLIGHTS', 'PARKING', 'EQUIPMENT_RENTAL', 'DRINKING_WATER'],
        photos: ['https://images.unsplash.com/photo-1540747913346-19e32dc3e97e'],
        address: {
          line1: 'Railway Station Road',
          line2: 'Ganj',
          city: 'Betul',
          state: 'Madhya Pradesh',
          pincode: '460001',
        },
        location: { type: 'Point', coordinates: [77.915, 21.912] },
        timezone: DEFAULT_TIMEZONE,
        contact: '+919828033332',
        rules: ['Rental bats & balls available at counter'],
        cancellationPolicy: cancellationModerate,
        rating: { avg: 4.8, count: 29 },
        minPricePaise: 60000,
        priceRange: { minPaise: 60000, maxPaise: 120000 },
        status: VenueStatus.LIVE,
      },
    ]);

    // 5. Operating Hours Configurations (Including Overnight 06:00 to 02:00)
    // Standard 06:00 to 23:00
    const standardDayHours = Array.from({ length: 7 }, (_, i) => ({
      dayOfWeek: i,
      open: '06:00',
      close: '23:00',
    }));

    // Overnight 06:00 to 02:00 (Next calendar day)
    const overnightHours = Array.from({ length: 7 }, (_, i) => ({
      dayOfWeek: i,
      open: '06:00',
      close: '02:00', // Overnight! 20 hours duration
    }));

    // 6. Create 16 Grounds across the 8 Venues
    console.log('🌱 Seeding 16 Grounds (Football, Cricket, Pickleball with overnight hours)...');
    const groundsData = [
      // V1: Bhopal Striker Arena
      {
        venue: v1!,
        name: 'Pitch Alpha (Overnight 5-a-side)',
        sport: SportType.FOOTBALL,
        size: '5-a-side',
        surface: 'Turf',
        hours: overnightHours,
        duration: 60,
      },
      {
        venue: v1!,
        name: 'Box Cricket Arena',
        sport: SportType.CRICKET,
        size: 'Box Cricket',
        surface: 'Turf',
        hours: standardDayHours,
        duration: 60,
      },

      // V2: Lake City Sports Club
      {
        venue: v2!,
        name: 'Pickleball Court 1',
        sport: SportType.PICKLEBALL,
        size: 'Standard (20x44 ft)',
        surface: 'Acrylic Hardcourt',
        hours: standardDayHours,
        duration: 60,
      },
      {
        venue: v2!,
        name: 'Lake View Cricket Ground',
        sport: SportType.CRICKET,
        size: 'Box Cricket',
        surface: 'Turf',
        hours: standardDayHours,
        duration: 60,
      },

      // V3: Kolar Turf Complex
      {
        venue: v3!,
        name: '7-a-side Football Arena',
        sport: SportType.FOOTBALL,
        size: '7-a-side',
        surface: 'AstroTurf',
        hours: standardDayHours,
        duration: 60,
      },
      {
        venue: v3!,
        name: 'Kolar Pickleball Court',
        sport: SportType.PICKLEBALL,
        size: 'Standard',
        surface: 'Synthetic Mat',
        hours: standardDayHours,
        duration: 60,
      },

      // V4: Indore Champions Turf
      {
        venue: v4!,
        name: 'Super Pitch (Overnight 6-a-side)',
        sport: SportType.FOOTBALL,
        size: '6-a-side',
        surface: 'Turf',
        hours: overnightHours,
        duration: 60,
      },
      {
        venue: v4!,
        name: 'Champions Pickleball Arena',
        sport: SportType.PICKLEBALL,
        size: 'Standard',
        surface: 'Acrylic Hardcourt',
        hours: standardDayHours,
        duration: 60,
      },

      // V5: Malwa Box Cricket & Turf
      {
        venue: v5!,
        name: 'Malwa Main Cricket Ground',
        sport: SportType.CRICKET,
        size: 'Full Box Net',
        surface: 'Turf',
        hours: standardDayHours,
        duration: 60,
      },
      {
        venue: v5!,
        name: 'Malwa Pickleball Court',
        sport: SportType.PICKLEBALL,
        size: 'Standard',
        surface: 'Hardcourt',
        hours: standardDayHours,
        duration: 60,
      },

      // V6: Super Corridor Sports Park
      {
        venue: v6!,
        name: 'Corridor Football Stadium',
        sport: SportType.FOOTBALL,
        size: '6-a-side',
        surface: 'Turf',
        hours: standardDayHours,
        duration: 60,
      },
      {
        venue: v6!,
        name: 'Pro Pickleball Court',
        sport: SportType.PICKLEBALL,
        size: 'Standard',
        surface: 'Cushioned Acrylic',
        hours: standardDayHours,
        duration: 60,
      },

      // V7: Betul Turf & Play
      {
        venue: v7!,
        name: 'Betul Night Owls Pitch',
        sport: SportType.FOOTBALL,
        size: '5-a-side',
        surface: 'Turf',
        hours: overnightHours,
        duration: 60,
      },
      {
        venue: v7!,
        name: 'Kothi Box Cricket Pitch',
        sport: SportType.CRICKET,
        size: 'Box Cricket',
        surface: 'Turf',
        hours: standardDayHours,
        duration: 60,
      },

      // V8: Satpura Sports Arena
      {
        venue: v8!,
        name: 'Satpura Cricket Field',
        sport: SportType.CRICKET,
        size: 'Box Cricket',
        surface: 'Turf',
        hours: standardDayHours,
        duration: 60,
      },
      {
        venue: v8!,
        name: 'Satpura Pickleball Hub',
        sport: SportType.PICKLEBALL,
        size: 'Standard',
        surface: 'Synthetic Turf',
        hours: standardDayHours,
        duration: 60,
      },
    ];

    const createdGrounds: any[] = [];
    for (const g of groundsData) {
      const [ground] = await GroundModel.create([
        {
          tenantId: g.venue.tenantId,
          venueId: g.venue._id,
          name: g.name,
          sport: g.sport,
          sizeLabel: g.size,
          surface: g.surface,
          capacity: g.sport === SportType.FOOTBALL ? 12 : g.sport === SportType.CRICKET ? 14 : 4,
          slotDurationMinutes: g.duration,
          operatingHours: g.hours,
          advanceBookingDays: 14,
          status: GroundStatus.ACTIVE,
        },
      ]);
      createdGrounds.push({ ground, venue: g.venue });
    }

    // 7. Seed Pricing Rules covering Weekday & Weekend for every ground
    console.log('💵 Seeding Pricing Rules for all 16 Grounds...');
    const pricingRulesToInsert: any[] = [];

    for (const { ground, venue } of createdGrounds) {
      const basePaise = venue.minPricePaise || 100000;
      const weekendPaise = Math.round(basePaise * 1.3);

      pricingRulesToInsert.push(
        {
          tenantId: venue.tenantId,
          groundId: ground._id,
          name: `${ground.name} Weekday Rate`,
          priority: 1,
          dayType: DayType.WEEKDAY,
          startTime: '00:00',
          endTime: '23:59',
          pricePaise: basePaise,
          active: true,
        },
        {
          tenantId: venue.tenantId,
          groundId: ground._id,
          name: `${ground.name} Weekend Rate`,
          priority: 2,
          dayType: DayType.WEEKEND,
          startTime: '00:00',
          endTime: '23:59',
          pricePaise: weekendPaise,
          active: true,
        },
      );
    }

    await PricingRuleModel.insertMany(pricingRulesToInsert);

    // 8. Generate 14 days of discrete bookable slots in UTC (Handling Overnight Roll-overs)
    console.log(
      '⏰ Generating 14 days of discrete bookable slots in UTC (including overnight hours)...',
    );
    const allSlots: any[] = [];
    const now = new Date();
    const timezone = DEFAULT_TIMEZONE;

    for (const { ground, venue } of createdGrounds) {
      for (let dayOffset = 0; dayOffset < 14; dayOffset++) {
        const targetDate = addDays(now, dayOffset);
        const zonedDay = toZonedTime(targetDate, timezone);
        const dayOfWeek = zonedDay.getDay();
        const dateStr = format(zonedDay, 'yyyy-MM-dd', { timeZone: timezone });
        const nextDateStr = format(addDays(zonedDay, 1), 'yyyy-MM-dd', { timeZone: timezone });

        const windows = ground.operatingHours.filter((h: any) => h.dayOfWeek === dayOfWeek);

        for (const window of windows) {
          const [openHour, openMin] = window.open.split(':').map(Number);
          const [closeHour, closeMin] = window.close.split(':').map(Number);

          const openMinute = (openHour || 0) * 60 + (openMin || 0);
          let endMinute = (closeHour || 0) * 60 + (closeMin || 0);

          if (endMinute <= openMinute) {
            endMinute += 24 * 60; // Next day
          }

          let currentMinute = openMinute;
          const durationMinutes = ground.slotDurationMinutes || 60;

          while (currentMinute + durationMinutes <= endMinute) {
            const startM = currentMinute;
            const endM = currentMinute + durationMinutes;

            const startTargetDate = startM >= 1440 ? nextDateStr : dateStr;
            const startMinuteOfDay = startM >= 1440 ? startM - 1440 : startM;
            const sH = Math.floor(startMinuteOfDay / 60);
            const sM = startMinuteOfDay % 60;

            const endTargetDate = endM >= 1440 ? nextDateStr : dateStr;
            const endMinuteOfDay = endM >= 1440 ? endM - 1440 : endM;
            const eH = Math.floor(endMinuteOfDay / 60);
            const eM = endMinuteOfDay % 60;

            const startStr = `${startTargetDate} ${String(sH).padStart(2, '0')}:${String(sM).padStart(2, '0')}:00`;
            const endStr = `${endTargetDate} ${String(eH).padStart(2, '0')}:${String(eM).padStart(2, '0')}:00`;

            const utcStart = fromZonedTime(startStr, timezone);
            const utcEnd = fromZonedTime(endStr, timezone);

            allSlots.push({
              tenantId: venue.tenantId,
              venueId: venue._id,
              groundId: ground._id,
              startTime: utcStart,
              endTime: utcEnd,
              status: SlotStatus.AVAILABLE,
            });

            currentMinute += durationMinutes;
          }
        }
      }
    }

    const insertedSlots = await SlotModel.insertMany(allSlots, { ordered: false });
    console.log(`✅ Seed complete! Successfully seeded:`);
    console.log(`   - 1 Admin: ${adminUser?.email}`);
    console.log(`   - 3 Players: ${player1?.name}, ${player2?.name}, ${player3?.name}`);
    console.log(
      `   - 3 Tenants in MP: ${tenantBhopal?.businessName}, ${tenantIndore?.businessName}, ${tenantBetul?.businessName}`,
    );
    console.log(`   - 8 LIVE Venues across Bhopal (3), Indore (3), and Betul (2)`);
    console.log(`   - 16 Grounds (Football, Cricket, Pickleball with overnight hours 06:00-02:00)`);
    console.log(`   - ${pricingRulesToInsert.length} Pricing Rules (Weekday and Weekend coverage)`);
    console.log(`   - ${insertedSlots.length} Bookable UTC Slots generated for next 14 days`);

    await mongoose.disconnect();
  });
}

seed()
  .then(() => process.exit(0))
  .catch(err => {
    console.error('❌ Seeding failed:', err);
    process.exit(1);
  });
