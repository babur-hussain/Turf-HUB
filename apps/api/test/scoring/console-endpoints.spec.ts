import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { Types } from 'mongoose';
import {
  BookingStatus,
  GroundStatus,
  KycStatus,
  TenantRole,
  TenantStatus,
  UserRole,
  UserStatus,
  VenueStatus,
} from '@turfhub/shared';
import { createLocalScoringHarness, LocalScoringHarness } from './helpers/local-scoring-app.helper';
import { MatchVisibility } from '../../src/modules/scoring/schemas/match.schema';

describe('S3 Group 1: Scoring Console Endpoints & legalActions Responses', () => {
  let harness: LocalScoringHarness;
  let tenantAId: Types.ObjectId;
  let tenantBId: Types.ObjectId;
  let venueA1Id: Types.ObjectId;
  let groundA1Id: Types.ObjectId;
  let ownerAId: Types.ObjectId;
  let ownerBId: Types.ObjectId;
  let player1Id: Types.ObjectId;
  let bookingId: Types.ObjectId;

  const TOKEN_OWNER_A = 'uid-owner-a';
  const TOKEN_OWNER_B = 'uid-owner-b';

  beforeAll(async () => {
    harness = await createLocalScoringHarness();
  }, 30000);

  afterAll(async () => {
    await harness.close();
  });

  beforeEach(async () => {
    await harness.clearDb();

    tenantAId = new Types.ObjectId();
    tenantBId = new Types.ObjectId();
    venueA1Id = new Types.ObjectId();
    groundA1Id = new Types.ObjectId();
    ownerAId = new Types.ObjectId();
    ownerBId = new Types.ObjectId();
    player1Id = new Types.ObjectId();
    bookingId = new Types.ObjectId();

    await harness.models.tenant.create([
      {
        _id: tenantAId,
        businessName: 'Alpha Sports',
        slug: 'alpha-sports',
        ownerUserId: ownerAId,
        contactPhone: '+919000000011',
        contactEmail: 'alpha@turfhub.local',
        address: { city: 'Bengaluru', state: 'KA' },
        agreement: { version: '1.0', acceptedAt: new Date(), acceptedByUserId: ownerAId },
        status: TenantStatus.ACTIVE,
        kyc: { status: KycStatus.VERIFIED },
        features: { scoring: true },
      },
      {
        _id: tenantBId,
        businessName: 'Beta Sports',
        slug: 'beta-sports',
        ownerUserId: ownerBId,
        contactPhone: '+919000000012',
        contactEmail: 'beta@turfhub.local',
        address: { city: 'Bengaluru', state: 'KA' },
        agreement: { version: '1.0', acceptedAt: new Date(), acceptedByUserId: ownerBId },
        status: TenantStatus.ACTIVE,
        kyc: { status: KycStatus.VERIFIED },
        features: { scoring: true },
      },
    ]);

    await harness.models.user.create([
      {
        _id: ownerAId,
        firebaseUid: TOKEN_OWNER_A,
        name: 'Owner Alpha',
        phone: '+919000000011',
        roles: [UserRole.OWNER],
        memberships: [{ tenantId: tenantAId, role: TenantRole.OWNER }],
        status: UserStatus.ACTIVE,
      },
      {
        _id: ownerBId,
        firebaseUid: TOKEN_OWNER_B,
        name: 'Owner Beta',
        phone: '+919000000012',
        roles: [UserRole.OWNER],
        memberships: [{ tenantId: tenantBId, role: TenantRole.OWNER }],
        status: UserStatus.ACTIVE,
      },
    ]);

    await harness.models.venue.create({
      _id: venueA1Id,
      tenantId: tenantAId,
      name: 'Alpha Turf',
      slug: 'alpha-turf',
      address: { line1: '1 Main Rd', city: 'Bengaluru', state: 'KA', pincode: '560001' },
      location: { type: 'Point', coordinates: [77.5946, 12.9716] },
      contact: '+919000000011',
      sports: ['CRICKET', 'BADMINTON'],
      status: VenueStatus.LIVE,
    });

    await harness.models.ground.create({
      _id: groundA1Id,
      tenantId: tenantAId,
      venueId: venueA1Id,
      name: 'Court 1',
      sport: 'BADMINTON',
      sizeLabel: 'Standard Court',
      surface: 'Synthetic',
      status: GroundStatus.ACTIVE,
    });

    const todayStart = new Date();
    const todayEnd = new Date(todayStart.getTime() + 60 * 60_000);
    await harness.models.booking.create({
      _id: bookingId,
      tenantId: tenantAId,
      venueId: venueA1Id,
      groundId: groundA1Id,
      userId: player1Id,
      slotIds: [new Types.ObjectId()],
      bookingCode: 'THSCOR01',
      startTime: todayStart,
      endTime: todayEnd,
      status: BookingStatus.CONFIRMED,
      idempotencyKey: 'idem-scoring-1',
      pricing: {
        subtotalPaise: 40000,
        discountPaise: 0,
        totalPaise: 40000,
        platformFeePaise: 1000,
        gatewayFeePaise: 0,
        ownerAmountPaise: 39000,
        commissionBpsApplied: 250,
      },
      customer: {
        name: 'Rohan Sharma',
        phone: '+919988776655',
      },
    });
  });

  it('attaches legalActions on match detail & event responses, supports paginated /events with void markers, recent participants, and bookings-for-scoring', async () => {
    const todayDate = new Date().toISOString().slice(0, 10);

    // 1. Bookings for scoring before match creation
    const preBookings = await request(harness.app.getHttpServer())
      .get(`/owner/bookings/for-scoring?date=${todayDate}`)
      .set('Authorization', `Bearer ${TOKEN_OWNER_A}`)
      .set('X-Tenant-Id', tenantAId.toString())
      .expect(200);

    expect(preBookings.body.data).toHaveLength(1);
    expect(preBookings.body.data[0].bookingId).toBe(bookingId.toString());
    expect(preBookings.body.data[0].customerFirstName).toBe('Rohan');
    expect(preBookings.body.data[0].linkedMatch).toBeNull();
    expect(JSON.stringify(preBookings.body)).not.toContain('9988776655');

    // 2. Create match with an adult + minor participant linked to booking
    const created = await request(harness.app.getHttpServer())
      .post('/owner/matches')
      .set('Authorization', `Bearer ${TOKEN_OWNER_A}`)
      .set('X-Tenant-Id', tenantAId.toString())
      .send({
        venueId: venueA1Id.toString(),
        groundId: groundA1Id.toString(),
        bookingId: bookingId.toString(),
        sport: 'BADMINTON',
        variant: 'singles',
        depth: 'STANDARD',
        scheduledAt: new Date().toISOString(),
        visibility: MatchVisibility.LINK,
        teams: [
          { teamId: 't1', name: 'Alpha Shuttle', shortName: 'ALP' },
          { teamId: 't2', name: 'Beta Shuttle', shortName: 'BET' },
        ],
        participants: [
          { participantId: 'p1', displayName: 'Vikram Patel', teamId: 't1', isGuest: true },
          {
            participantId: 'p2',
            displayName: 'Arjun Kumar',
            teamId: 't2',
            isGuest: true,
            isMinor: true,
          },
        ],
      })
      .expect(201);

    const matchId = created.body.match._id || created.body.match.id;

    // 3. GET /owner/matches/:id includes legalActions requiring START_MATCH
    const detailRes = await request(harness.app.getHttpServer())
      .get(`/owner/matches/${matchId}`)
      .set('Authorization', `Bearer ${TOKEN_OWNER_A}`)
      .set('X-Tenant-Id', tenantAId.toString())
      .expect(200);

    expect(detailRes.body.legalActions.status).toBe('SCHEDULED');
    expect(detailRes.body.legalActions.requiredNext[0].code).toBe('START_MATCH');

    // 4. Claim lease, start match, score point, undo point
    await request(harness.app.getHttpServer())
      .post(`/owner/matches/${matchId}/scorer/claim`)
      .set('Authorization', `Bearer ${TOKEN_OWNER_A}`)
      .set('X-Tenant-Id', tenantAId.toString())
      .expect(200);

    const startRes = await request(harness.app.getHttpServer())
      .post(`/owner/matches/${matchId}/start`)
      .set('Authorization', `Bearer ${TOKEN_OWNER_A}`)
      .set('X-Tenant-Id', tenantAId.toString())
      .send({})
      .expect(200);
    expect(startRes.body.legalActions.status).toBe('LIVE');
    expect(
      startRes.body.legalActions.availableEvents.some((a: any) => a.eventType === 'POINT'),
    ).toBe(true);

    const ptRes = await request(harness.app.getHttpServer())
      .post(`/owner/matches/${matchId}/events`)
      .set('Authorization', `Bearer ${TOKEN_OWNER_A}`)
      .set('X-Tenant-Id', tenantAId.toString())
      .send({
        eventId: 'pt-1',
        expectedSeq: startRes.body.seq,
        type: 'POINT',
        payload: { winnerTeamId: 't1', participantId: 'p1' },
      })
      .expect(200);
    expect(ptRes.body.legalActions.status).toBe('LIVE');

    await request(harness.app.getHttpServer())
      .post(`/owner/matches/${matchId}/undo`)
      .set('Authorization', `Bearer ${TOKEN_OWNER_A}`)
      .set('X-Tenant-Id', tenantAId.toString())
      .send({ reason: 'Mis-tap point' })
      .expect(200);

    // 5. GET /owner/matches/:id/events returns paginated events with isVoided marker on pt-1
    const eventsRes = await request(harness.app.getHttpServer())
      .get(`/owner/matches/${matchId}/events?limit=2`)
      .set('Authorization', `Bearer ${TOKEN_OWNER_A}`)
      .set('X-Tenant-Id', tenantAId.toString())
      .expect(200);

    expect(eventsRes.body.data).toHaveLength(2);
    expect(eventsRes.body.meta.hasMore).toBe(true);
    const pointRow = eventsRes.body.data.find((e: any) => e.eventId === 'pt-1');
    expect(pointRow?.isVoided).toBe(true);

    const page2Res = await request(harness.app.getHttpServer())
      .get(`/owner/matches/${matchId}/events?cursor=${eventsRes.body.meta.nextCursor}&limit=5`)
      .set('Authorization', `Bearer ${TOKEN_OWNER_A}`)
      .set('X-Tenant-Id', tenantAId.toString())
      .expect(200);
    expect(page2Res.body.data.length).toBeGreaterThanOrEqual(2);

    // 6. Recent participants respects tenant boundary and masks minor names
    const recentA = await request(harness.app.getHttpServer())
      .get('/owner/participants/recent')
      .set('Authorization', `Bearer ${TOKEN_OWNER_A}`)
      .set('X-Tenant-Id', tenantAId.toString())
      .expect(200);

    const namesA = recentA.body.data.map((d: any) => d.displayName);
    expect(namesA).toContain('Vikram Patel');
    expect(namesA).toContain('Arjun K.');
    expect(namesA).not.toContain('Arjun Kumar');

    const recentB = await request(harness.app.getHttpServer())
      .get('/owner/participants/recent')
      .set('Authorization', `Bearer ${TOKEN_OWNER_B}`)
      .set('X-Tenant-Id', tenantBId.toString())
      .expect(200);
    expect(recentB.body.data).toHaveLength(0);

    // 7. Bookings for scoring now reflects linkedMatch
    const postBookings = await request(harness.app.getHttpServer())
      .get(`/owner/bookings/for-scoring?date=${todayDate}`)
      .set('Authorization', `Bearer ${TOKEN_OWNER_A}`)
      .set('X-Tenant-Id', tenantAId.toString())
      .expect(200);
    expect(postBookings.body.data[0].linkedMatch?.matchId).toBe(matchId);
  });
});
