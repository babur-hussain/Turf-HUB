import * as fs from 'fs';
import * as path from 'path';
import mongoose from 'mongoose';
import { format, fromZonedTime, toZonedTime } from 'date-fns-tz';
import {
  DayType,
  DEFAULT_COMMISSION_BPS,
  DEFAULT_TIMEZONE,
  GatewayFeePolicy,
  GroundStatus,
  KycStatus,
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
        const val = rest.join('=').trim().replace(/^["']|["']$/g, '');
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
    const mongoUri =
      process.env.MONGO_URI || 'mongodb://localhost:27017/turfhub?replicaSet=rs0';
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

  // 1. Create Super Admin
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

  // 2. Create 3 Players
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

  // 3. Create Tenant 1 (PowerPlay Bangalore)
  console.log('🏟️ Seeding Tenant 1: PowerPlay Arena (Bangalore)...');
  const [owner1] = await UserModel.create([
    {
      firebaseUid: 'owner_vikram_uid',
      phone: '+919811111111',
      email: 'owner@powerplayarena.com',
      name: 'Vikram Reddy',
      roles: [UserRole.OWNER],
      status: UserStatus.ACTIVE,
    },
  ]);

  const [tenant1] = await TenantModel.create([
    {
      ownerUserId: owner1!._id,
      businessName: 'PowerPlay Sports Arena',
      slug: 'powerplay-bangalore',
      contactPhone: '+919811111111',
      contactEmail: 'contact@powerplayarena.com',
      commissionBps: DEFAULT_COMMISSION_BPS,
      gatewayFeePolicy: GatewayFeePolicy.OWNER_BEARS,
      settlementMode: SettlementMode.AFTER_SLOT,
      status: TenantStatus.ACTIVE,
      kyc: {
        status: KycStatus.VERIFIED,
        panLast4: '4321',
        gstin: '29ABCDE1234F1Z5',
        bankAccountLast4: '9876',
        documents: [],
      },
      razorpay: {
        linkedAccountId: 'acc_test_powerplay_1',
        onboardingStatus: 'activated',
        activatedAt: new Date(),
      },
    },
  ]);

  await UserModel.updateOne(
    { _id: owner1!._id },
    {
      $push: {
        memberships: {
          tenantId: tenant1!._id,
          role: TenantRole.OWNER,
        },
      },
    },
  );

  const [venue1] = await VenueModel.create([
    {
      tenantId: tenant1!._id,
      name: 'PowerPlay Arena Indiranagar',
      slug: 'powerplay-indiranagar',
      description: 'Premier sports turf for Box Cricket and Football in central Bangalore.',
      sports: [SportType.CRICKET, SportType.FOOTBALL],
      amenities: ['Floodlights', 'Parking', 'Changing Room', 'Drinking Water', 'Cafeteria'],
      photos: ['https://assets.turfhub.in/venues/powerplay-1.jpg'],
      address: {
        line1: '100 Feet Rd',
        line2: 'HAL 2nd Stage, Indiranagar',
        city: 'Bangalore',
        state: 'Karnataka',
        pincode: '560038',
      },
      location: {
        type: 'Point',
        coordinates: [77.6412, 12.9719],
      },
      timezone: DEFAULT_TIMEZONE,
      contact: '+919811111111',
      rules: ['Non-marking shoes only', 'No smoking or alcohol on premises'],
      cancellationPolicy: {
        tiers: [
          { hoursBeforeStart: 24, refundPercent: 100 },
          { hoursBeforeStart: 6, refundPercent: 50 },
        ],
      },
      rating: { avg: 4.8, count: 124 },
      status: VenueStatus.LIVE,
    },
  ]);

  const standardOperatingHours = [
    { dayOfWeek: 0, open: '06:00', close: '23:00' },
    { dayOfWeek: 1, open: '06:00', close: '23:00' },
    { dayOfWeek: 2, open: '06:00', close: '23:00' },
    { dayOfWeek: 3, open: '06:00', close: '23:00' },
    { dayOfWeek: 4, open: '06:00', close: '23:00' },
    { dayOfWeek: 5, open: '06:00', close: '23:00' },
    { dayOfWeek: 6, open: '06:00', close: '23:00' },
  ];

  const [t1Ground1, t1Ground2] = await GroundModel.create([
    {
      tenantId: tenant1!._id,
      venueId: venue1!._id,
      name: 'Box Cricket Pitch Alpha',
      sport: SportType.CRICKET,
      sizeLabel: 'Box Cricket (10-14 Players)',
      surface: 'Artificial Turf 50mm',
      capacity: 14,
      slotDurationMinutes: 60,
      operatingHours: standardOperatingHours,
      status: GroundStatus.ACTIVE,
    },
    {
      tenantId: tenant1!._id,
      venueId: venue1!._id,
      name: '5-a-side Football Turf',
      sport: SportType.FOOTBALL,
      sizeLabel: '5-a-side',
      surface: 'FIFA Standard AstroTurf',
      capacity: 10,
      slotDurationMinutes: 60,
      operatingHours: standardOperatingHours,
      status: GroundStatus.ACTIVE,
    },
  ]);

  // Pricing rules for Tenant 1
  await PricingRuleModel.create([
    {
      tenantId: tenant1!._id,
      groundId: t1Ground1!._id,
      name: 'Weekday Box Cricket Rate',
      priority: 1,
      dayType: DayType.WEEKDAY,
      startTime: '06:00',
      endTime: '23:00',
      pricePaise: 120000, // ₹1,200
      active: true,
    },
    {
      tenantId: tenant1!._id,
      groundId: t1Ground1!._id,
      name: 'Weekend Box Cricket Rate',
      priority: 2,
      dayType: DayType.WEEKEND,
      startTime: '06:00',
      endTime: '23:00',
      pricePaise: 160000, // ₹1,600
      active: true,
    },
    {
      tenantId: tenant1!._id,
      groundId: t1Ground2!._id,
      name: 'Weekday Football Rate',
      priority: 1,
      dayType: DayType.WEEKDAY,
      startTime: '06:00',
      endTime: '23:00',
      pricePaise: 150000, // ₹1,500
      active: true,
    },
    {
      tenantId: tenant1!._id,
      groundId: t1Ground2!._id,
      name: 'Weekend Football Rate',
      priority: 2,
      dayType: DayType.WEEKEND,
      startTime: '06:00',
      endTime: '23:00',
      pricePaise: 200000, // ₹2,000
      active: true,
    },
  ]);

  // 4. Create Tenant 2 (SmashZone Hyderabad)
  console.log('🏸 Seeding Tenant 2: SmashZone (Hyderabad)...');
  const [owner2] = await UserModel.create([
    {
      firebaseUid: 'owner_suresh_uid',
      phone: '+919822222222',
      email: 'owner@smashzone.com',
      name: 'Suresh Nambiar',
      roles: [UserRole.OWNER],
      status: UserStatus.ACTIVE,
    },
  ]);

  const [tenant2] = await TenantModel.create([
    {
      ownerUserId: owner2!._id,
      businessName: 'SmashZone Badminton Hub',
      slug: 'smashzone-hyderabad',
      contactPhone: '+919822222222',
      contactEmail: 'contact@smashzone.com',
      commissionBps: DEFAULT_COMMISSION_BPS,
      gatewayFeePolicy: GatewayFeePolicy.OWNER_BEARS,
      settlementMode: SettlementMode.AFTER_SLOT,
      status: TenantStatus.ACTIVE,
      kyc: {
        status: KycStatus.VERIFIED,
        panLast4: '5678',
        gstin: '36ABCDE5678F1Z8',
        bankAccountLast4: '4321',
        documents: [],
      },
      razorpay: {
        linkedAccountId: 'acc_test_smashzone_2',
        onboardingStatus: 'activated',
        activatedAt: new Date(),
      },
    },
  ]);

  await UserModel.updateOne(
    { _id: owner2!._id },
    {
      $push: {
        memberships: {
          tenantId: tenant2!._id,
          role: TenantRole.OWNER,
        },
      },
    },
  );

  const [venue2] = await VenueModel.create([
    {
      tenantId: tenant2!._id,
      name: 'SmashZone Gachibowli',
      slug: 'smashzone-gachibowli',
      description: 'International tournament-grade wooden badminton courts in Gachibowli.',
      sports: [SportType.BADMINTON],
      amenities: ['Wooden Courts', 'AC Lounge', 'Shower', 'Locker Room', 'Parking'],
      photos: ['https://assets.turfhub.in/venues/smashzone-1.jpg'],
      address: {
        line1: 'Old Mumbai Highway',
        line2: 'Gachibowli',
        city: 'Hyderabad',
        state: 'Telangana',
        pincode: '500032',
      },
      location: {
        type: 'Point',
        coordinates: [78.3489, 17.4401],
      },
      timezone: DEFAULT_TIMEZONE,
      contact: '+919822222222',
      rules: ['Non-marking shoes mandatory', 'Racquets available on rent'],
      cancellationPolicy: {
        tiers: [{ hoursBeforeStart: 12, refundPercent: 100 }],
      },
      rating: { avg: 4.9, count: 88 },
      status: VenueStatus.LIVE,
    },
  ]);

  const [t2Ground1, t2Ground2] = await GroundModel.create([
    {
      tenantId: tenant2!._id,
      venueId: venue2!._id,
      name: 'Badminton Court 1',
      sport: SportType.BADMINTON,
      sizeLabel: 'Singles / Doubles Court',
      surface: 'BWF Certified Teak Wood',
      capacity: 4,
      slotDurationMinutes: 60,
      operatingHours: standardOperatingHours,
      status: GroundStatus.ACTIVE,
    },
    {
      tenantId: tenant2!._id,
      venueId: venue2!._id,
      name: 'Badminton Court 2',
      sport: SportType.BADMINTON,
      sizeLabel: 'Singles / Doubles Court',
      surface: 'BWF Synthetic Mat',
      capacity: 4,
      slotDurationMinutes: 60,
      operatingHours: standardOperatingHours,
      status: GroundStatus.ACTIVE,
    },
  ]);

  // Pricing rules for Tenant 2
  await PricingRuleModel.create([
    {
      tenantId: tenant2!._id,
      groundId: t2Ground1!._id,
      name: 'Badminton Court 1 Standard Rate',
      priority: 1,
      dayType: DayType.ALL,
      startTime: '06:00',
      endTime: '23:00',
      pricePaise: 60000, // ₹600
      active: true,
    },
    {
      tenantId: tenant2!._id,
      groundId: t2Ground2!._id,
      name: 'Badminton Court 2 Standard Rate',
      priority: 1,
      dayType: DayType.ALL,
      startTime: '06:00',
      endTime: '23:00',
      pricePaise: 60000, // ₹600
      active: true,
    },
  ]);

  // 5. Generate 14 days of slots for all 4 grounds
  console.log('⏰ Generating 14 days of bookable slots in UTC...');
  const groundsToSeed = [
    { ground: t1Ground1!, tenantId: tenant1!._id, venueId: venue1!._id },
    { ground: t1Ground2!, tenantId: tenant1!._id, venueId: venue1!._id },
    { ground: t2Ground1!, tenantId: tenant2!._id, venueId: venue2!._id },
    { ground: t2Ground2!, tenantId: tenant2!._id, venueId: venue2!._id },
  ];

  const now = new Date();
  const allSlots: any[] = [];

  for (const { ground, tenantId, venueId } of groundsToSeed) {
    for (let dayOffset = 0; dayOffset < 14; dayOffset++) {
      const targetDate = new Date(now.getTime() + dayOffset * 24 * 60 * 60 * 1000);
      const zonedDay = toZonedTime(targetDate, DEFAULT_TIMEZONE);
      const dateStr = format(zonedDay, 'yyyy-MM-dd', { timeZone: DEFAULT_TIMEZONE });

      // Slots from 06:00 to 23:00 (17 hours = 17 slots of 60 mins)
      for (let hour = 6; hour < 23; hour++) {
        const startStr = `${dateStr} ${String(hour).padStart(2, '0')}:00:00`;
        const endStr = `${dateStr} ${String(hour + 1).padStart(2, '0')}:00:00`;

        const utcStart = fromZonedTime(startStr, DEFAULT_TIMEZONE);
        const utcEnd = fromZonedTime(endStr, DEFAULT_TIMEZONE);

        allSlots.push({
          tenantId,
          venueId,
          groundId: ground._id,
          startTime: utcStart,
          endTime: utcEnd,
          status: SlotStatus.AVAILABLE,
        });
      }
    }
  }

  const insertedSlots = await SlotModel.insertMany(allSlots, { ordered: false });
  console.log(`✅ Seed complete! Created:`);
  console.log(`   - 1 Admin: ${adminUser?.email}`);
  console.log(`   - 3 Players: ${player1?.name}, ${player2?.name}, ${player3?.name}`);
  console.log(`   - 2 Tenants: ${tenant1?.businessName}, ${tenant2?.businessName}`);
  console.log(`   - 2 Venues: ${venue1?.name}, ${venue2?.name}`);
  console.log(`   - 4 Grounds with Pricing Rules`);
  console.log(`   - ${insertedSlots.length} Slots (14 days @ 17 slots/day across 4 grounds)`);

  await mongoose.disconnect();
  });
}

seed()
  .then(() => process.exit(0))
  .catch(err => {
    console.error('❌ Seeding failed:', err);
    process.exit(1);
  });
