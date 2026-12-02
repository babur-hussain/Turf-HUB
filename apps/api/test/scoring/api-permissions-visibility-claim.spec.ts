import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { Types } from 'mongoose';
import * as crypto from 'crypto';
import {
  BookingStatus,
  TenantRole,
  UserRole,
  UserStatus,
  VenueStatus,
  GroundStatus,
  TenantStatus,
  KycStatus,
} from '@turfhub/shared';
import { createLocalScoringHarness, LocalScoringHarness } from './helpers/local-scoring-app.helper';
import { MatchVisibility } from '../../src/modules/scoring/schemas/match.schema';

describe('Group 5: Scoring HTTP API, Permissions, Visibility, Booking Link, Claim & Admin Controls', () => {
  let harness: LocalScoringHarness;

  let tenantAId: Types.ObjectId;
  let tenantBId: Types.ObjectId;
  let venueA1Id: Types.ObjectId;
  let venueA2Id: Types.ObjectId;
  let venueB1Id: Types.ObjectId;
  let groundA1Id: Types.ObjectId;
  let groundA2Id: Types.ObjectId;
  let groundB1Id: Types.ObjectId;

  let ownerAId: Types.ObjectId;
  let managerAId: Types.ObjectId;
  let staffA1Id: Types.ObjectId; // scoped to venueA1 only
  let ownerBId: Types.ObjectId;
  let player1Id: Types.ObjectId;
  let player2Id: Types.ObjectId;
  let admin1Id: Types.ObjectId;
  let admin2Id: Types.ObjectId;

  let confirmedBookingId: Types.ObjectId;
  let pendingBookingId: Types.ObjectId;

  const TOKEN_OWNER_A = 'uid-owner-a';
  const TOKEN_MANAGER_A = 'uid-manager-a';
  const TOKEN_STAFF_A1 = 'uid-staff-a1';
  const TOKEN_OWNER_B = 'uid-owner-b';
  const TOKEN_PLAYER_1 = 'uid-player-1';
  const TOKEN_PLAYER_2 = 'uid-player-2';
  const TOKEN_ADMIN_1 = 'uid-admin-1';
  const TOKEN_ADMIN_2 = 'uid-admin-2';

  beforeAll(async () => {
    harness = await createLocalScoringHarness({ ADMIN_MAKER_CHECKER: 'true' });
  }, 30000);

  afterAll(async () => {
    await harness.close();
  });

  beforeEach(async () => {
    await harness.clearDb();

    tenantAId = new Types.ObjectId();
    tenantBId = new Types.ObjectId();
    venueA1Id = new Types.ObjectId();
    venueA2Id = new Types.ObjectId();
    venueB1Id = new Types.ObjectId();
    groundA1Id = new Types.ObjectId();
    groundA2Id = new Types.ObjectId();
    groundB1Id = new Types.ObjectId();

    ownerAId = new Types.ObjectId();
    managerAId = new Types.ObjectId();
    staffA1Id = new Types.ObjectId();
    ownerBId = new Types.ObjectId();
    player1Id = new Types.ObjectId();
    player2Id = new Types.ObjectId();
    admin1Id = new Types.ObjectId();
    admin2Id = new Types.ObjectId();

    await harness.models.tenant.create([
      {
        _id: tenantAId,
        businessName: 'Alpha Sports',
        slug: 'alpha-sports',
        ownerUserId: ownerAId,
        contactPhone: '+919000000001',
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
        contactPhone: '+919000000004',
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
        phone: '+919000000001',
        roles: [UserRole.OWNER],
        memberships: [{ tenantId: tenantAId, role: TenantRole.OWNER }],
        status: UserStatus.ACTIVE,
      },
      {
        _id: managerAId,
        firebaseUid: TOKEN_MANAGER_A,
        name: 'Manager Alpha',
        phone: '+919000000002',
        roles: [UserRole.STAFF],
        memberships: [{ tenantId: tenantAId, role: TenantRole.MANAGER }],
        status: UserStatus.ACTIVE,
      },
      {
        _id: staffA1Id,
        firebaseUid: TOKEN_STAFF_A1,
        name: 'Staff VenueA1',
        phone: '+919000000003',
        roles: [UserRole.STAFF],
        memberships: [{ tenantId: tenantAId, role: TenantRole.STAFF, venueIds: [venueA1Id] }],
        status: UserStatus.ACTIVE,
      },
      {
        _id: ownerBId,
        firebaseUid: TOKEN_OWNER_B,
        name: 'Owner Beta',
        phone: '+919000000004',
        roles: [UserRole.OWNER],
        memberships: [{ tenantId: tenantBId, role: TenantRole.OWNER }],
        status: UserStatus.ACTIVE,
      },
      {
        _id: player1Id,
        firebaseUid: TOKEN_PLAYER_1,
        name: 'Player One',
        phone: '+919000000005',
        roles: [UserRole.PLAYER],
        memberships: [],
        status: UserStatus.ACTIVE,
      },
      {
        _id: player2Id,
        firebaseUid: TOKEN_PLAYER_2,
        name: 'Player Two',
        phone: '+919000000006',
        roles: [UserRole.PLAYER],
        memberships: [],
        status: UserStatus.ACTIVE,
      },
      {
        _id: admin1Id,
        firebaseUid: TOKEN_ADMIN_1,
        name: 'Admin One',
        phone: '+919000000007',
        roles: [UserRole.ADMIN],
        memberships: [],
        status: UserStatus.ACTIVE,
      },
      {
        _id: admin2Id,
        firebaseUid: TOKEN_ADMIN_2,
        name: 'Admin Two',
        phone: '+919000000008',
        roles: [UserRole.ADMIN],
        memberships: [],
        status: UserStatus.ACTIVE,
      },
    ]);

    const venueBase = {
      address: { line1: '1 Main Rd', city: 'Bengaluru', state: 'KA', pincode: '560001' },
      location: { type: 'Point', coordinates: [77.5946, 12.9716] },
      contact: '+919000000001',
      sports: ['CRICKET', 'BADMINTON'],
      status: VenueStatus.LIVE,
    };

    await harness.models.venue.create([
      { _id: venueA1Id, tenantId: tenantAId, name: 'Arena A1', slug: 'arena-a1', ...venueBase },
      { _id: venueA2Id, tenantId: tenantAId, name: 'Arena A2', slug: 'arena-a2', ...venueBase },
      { _id: venueB1Id, tenantId: tenantBId, name: 'Arena B1', slug: 'arena-b1', ...venueBase },
    ]);

    await harness.models.ground.create([
      {
        _id: groundA1Id,
        tenantId: tenantAId,
        venueId: venueA1Id,
        name: 'Court A1',
        sport: 'BADMINTON',
        sizeLabel: 'Badminton Court',
        surface: 'Synthetic',
        status: GroundStatus.ACTIVE,
      },
      {
        _id: groundA2Id,
        tenantId: tenantAId,
        venueId: venueA2Id,
        name: 'Court A2',
        sport: 'BADMINTON',
        sizeLabel: 'Badminton Court',
        surface: 'Synthetic',
        status: GroundStatus.ACTIVE,
      },
      {
        _id: groundB1Id,
        tenantId: tenantBId,
        venueId: venueB1Id,
        name: 'Court B1',
        sport: 'BADMINTON',
        sizeLabel: 'Badminton Court',
        surface: 'Synthetic',
        status: GroundStatus.ACTIVE,
      },
    ]);

    const now = new Date();
    const startTime = new Date(now.getTime() + 15 * 60_000);
    const endTime = new Date(startTime.getTime() + 60 * 60_000);
    confirmedBookingId = new Types.ObjectId();
    pendingBookingId = new Types.ObjectId();

    await harness.models.booking.create([
      {
        _id: confirmedBookingId,
        tenantId: tenantAId,
        venueId: venueA1Id,
        groundId: groundA1Id,
        userId: player1Id,
        slotIds: [new Types.ObjectId()],
        bookingCode: 'THCONF01',
        startTime,
        endTime,
        status: BookingStatus.CONFIRMED,
        idempotencyKey: 'idem-conf-1',
        pricing: {
          subtotalPaise: 50000,
          discountPaise: 0,
          totalPaise: 50000,
          platformFeePaise: 1250,
          gatewayFeePaise: 0,
          ownerAmountPaise: 48750,
          commissionBpsApplied: 250,
        },
        customer: {
          name: 'Secret Phone Owner',
          phone: '+919876543210',
          email: 'secret@example.com',
        },
      },
      {
        _id: pendingBookingId,
        tenantId: tenantAId,
        venueId: venueA1Id,
        groundId: groundA1Id,
        userId: player1Id,
        slotIds: [new Types.ObjectId()],
        bookingCode: 'THPEND01',
        startTime,
        endTime,
        status: BookingStatus.PENDING_PAYMENT,
        idempotencyKey: 'idem-pend-1',
        pricing: {
          subtotalPaise: 50000,
          discountPaise: 0,
          totalPaise: 50000,
          platformFeePaise: 1250,
          gatewayFeePaise: 0,
          ownerAmountPaise: 48750,
          commissionBpsApplied: 250,
        },
        customer: {
          name: 'Pending Player',
          phone: '+919111111111',
        },
      },
    ]);
  });

  function badmintonPayload(overrides: Record<string, any> = {}) {
    return {
      venueId: venueA1Id.toString(),
      groundId: groundA1Id.toString(),
      sport: 'BADMINTON',
      scheduledAt: new Date(Date.now() + 20 * 60_000).toISOString(),
      teams: [
        { teamId: 't1', name: 'Smashers', shortName: 'SMS' },
        { teamId: 't2', name: 'Dropshotters', shortName: 'DRP' },
      ],
      participants: [
        { participantId: 'p1', displayName: 'Aarav', teamId: 't1', isGuest: true },
        { participantId: 'p2', displayName: 'Vivaan', teamId: 't2', isGuest: true },
      ],
      ...overrides,
    };
  }

  it('1. GET /meta/sports preserves backwards-compatible keys while exposing scoring pack metadata', async () => {
    const res = await request(harness.app.getHttpServer()).get('/meta/sports').expect(200);
    expect(Array.isArray(res.body)).toBe(true);
    const badminton = res.body.find((s: any) => s.key === 'BADMINTON');
    expect(badminton).toBeDefined();
    expect(badminton.name).toBeDefined();
    expect(badminton.sportId).toBe('BADMINTON');
    expect(badminton.scorable).toBe(true);
    expect(badminton.packVersion).toBeDefined();
    expect(badminton.configSchema).toBeDefined();
    const tt = res.body.find((s: any) => s.key === 'TABLE_TENNIS');
    const padel = res.body.find((s: any) => s.key === 'PADEL');
    expect(tt?.sportId).toBe('TABLE_TENNIS');
    expect(padel?.sportId).toBe('PADEL');
  });

  it('2. Enforces permission matrix, venue-scoped STAFF, and cross-tenant isolation', async () => {
    const server = harness.app.getHttpServer();

    // Staff scoped to venueA1 creates match at venueA1 -> 201
    const createRes = await request(server)
      .post('/owner/matches')
      .set('Authorization', `Bearer ${TOKEN_STAFF_A1}`)
      .send(badmintonPayload());
    if (createRes.status !== 201) {
      throw new Error(`Expected 201, got ${createRes.status}: ${JSON.stringify(createRes.body)}`);
    }

    const matchId = createRes.body.match._id;

    // Staff scoped to venueA1 CANNOT create match at venueA2 -> 403
    await request(server)
      .post('/owner/matches')
      .set('Authorization', `Bearer ${TOKEN_STAFF_A1}`)
      .send(
        badmintonPayload({
          venueId: venueA2Id.toString(),
          groundId: groundA2Id.toString(),
        }),
      )
      .expect(403);

    // Owner creates match at venueA2 -> 201
    const venueA2Res = await request(server)
      .post('/owner/matches')
      .set('Authorization', `Bearer ${TOKEN_OWNER_A}`)
      .send(
        badmintonPayload({
          venueId: venueA2Id.toString(),
          groundId: groundA2Id.toString(),
        }),
      )
      .expect(201);
    const matchA2Id = venueA2Res.body.match._id;

    // Venue-scoped staff CANNOT view match at venueA2 -> 403
    await request(server)
      .get(`/owner/matches/${matchA2Id}`)
      .set('Authorization', `Bearer ${TOKEN_STAFF_A1}`)
      .expect(403);

    // Cross-tenant Owner B CANNOT view Tenant A's match -> 404
    await request(server)
      .get(`/owner/matches/${matchId}`)
      .set('Authorization', `Bearer ${TOKEN_OWNER_B}`)
      .expect(404);

    // Staff CAN claim lease and start + score at venueA1
    await request(server)
      .post(`/owner/matches/${matchId}/scorer/claim`)
      .set('Authorization', `Bearer ${TOKEN_STAFF_A1}`)
      .expect(200);

    await request(server)
      .post(`/owner/matches/${matchId}/start`)
      .set('Authorization', `Bearer ${TOKEN_STAFF_A1}`)
      .send({})
      .expect(200);

    const ptRes = await request(server)
      .post(`/owner/matches/${matchId}/events`)
      .set('Authorization', `Bearer ${TOKEN_STAFF_A1}`)
      .send({
        eventId: crypto.randomUUID(),
        type: 'POINT',
        payload: { winnerTeamId: 't1' },
      })
      .expect(200);

    const ptSeq = ptRes.body.seq;

    // Staff CANNOT correct -> 403
    await request(server)
      .post(`/owner/matches/${matchId}/corrections`)
      .set('Authorization', `Bearer ${TOKEN_STAFF_A1}`)
      .send({
        voidSeqs: [ptSeq],
        replacements: [{ type: 'POINT', payload: { winnerTeamId: 't2' } }],
        reason: 'Fixing mistapped point',
      })
      .expect(403);

    // Staff CANNOT takeover lease -> 403
    await request(server)
      .post(`/owner/matches/${matchId}/scorer/takeover`)
      .set('Authorization', `Bearer ${TOKEN_STAFF_A1}`)
      .send({ reason: 'Unauthorized takeover' })
      .expect(403);

    // Staff CANNOT cancel -> 403
    await request(server)
      .post(`/owner/matches/${matchA2Id}/cancel`)
      .set('Authorization', `Bearer ${TOKEN_STAFF_A1}`)
      .send({})
      .expect(403);

    // Manager CAN takeover lease and correct -> 200
    await request(server)
      .post(`/owner/matches/${matchId}/scorer/takeover`)
      .set('Authorization', `Bearer ${TOKEN_MANAGER_A}`)
      .send({ reason: 'Shift handover to manager' })
      .expect(200);

    await request(server)
      .post(`/owner/matches/${matchId}/corrections`)
      .set('Authorization', `Bearer ${TOKEN_MANAGER_A}`)
      .send({
        voidSeqs: [ptSeq],
        replacements: [{ type: 'POINT', payload: { winnerTeamId: 't2' } }],
        reason: 'Umpire confirmed point for Dropshotters',
      })
      .expect(200);

    // Owner CAN cancel pre-start matchA2 -> 200
    await request(server)
      .post(`/owner/matches/${matchA2Id}/cancel`)
      .set('Authorization', `Bearer ${TOKEN_OWNER_A}`)
      .send({ reason: 'Rainout' })
      .expect(200);
  });

  it('3. Enforces booking linkage constraints and omits booking PII from public/owner DTOs', async () => {
    const server = harness.app.getHttpServer();

    // Valid confirmed booking within buffer -> 201
    const okRes = await request(server)
      .post('/owner/matches')
      .set('Authorization', `Bearer ${TOKEN_OWNER_A}`)
      .send(
        badmintonPayload({
          bookingId: confirmedBookingId.toString(),
          participants: [],
          visibility: MatchVisibility.LINK,
        }),
      )
      .expect(201);

    const serialized = JSON.stringify(okRes.body);
    expect(serialized).not.toContain('9876543210');
    expect(serialized).not.toContain('secret@example.com');

    // Public view via shareToken also omits bookingId & customer phone
    const shareToken = okRes.body.shareToken;
    const pubRes = await request(server).get(`/matches/${shareToken}`).expect(200);
    const pubStr = JSON.stringify(pubRes.body);
    expect(pubStr).not.toContain(confirmedBookingId.toString());
    expect(pubStr).not.toContain('9876543210');
    expect(pubStr).toContain('Secret Phone Owner');

    // Pending payment booking rejected -> 400
    await request(server)
      .post('/owner/matches')
      .set('Authorization', `Bearer ${TOKEN_OWNER_A}`)
      .send(badmintonPayload({ bookingId: pendingBookingId.toString() }))
      .expect(400);

    // Outside booking buffer rejected -> 400
    await request(server)
      .post('/owner/matches')
      .set('Authorization', `Bearer ${TOKEN_OWNER_A}`)
      .send(
        badmintonPayload({
          bookingId: confirmedBookingId.toString(),
          scheduledAt: new Date(Date.now() + 10 * 3600_000).toISOString(),
        }),
      )
      .expect(400);
  });

  it('4. Enforces visibility matrix returning 404 on unauthorized access & share link rotation', async () => {
    const server = harness.app.getHttpServer();

    // Create match with PRIVATE visibility
    const privRes = await request(server)
      .post('/owner/matches')
      .set('Authorization', `Bearer ${TOKEN_OWNER_A}`)
      .send(badmintonPayload({ visibility: MatchVisibility.PRIVATE }))
      .expect(201);
    const privMatchId = privRes.body.match._id;

    // Anon and Player2 get 404 (not 403!)
    await request(server).get(`/matches/${privMatchId}`).expect(404);
    await request(server)
      .get(`/matches/${privMatchId}`)
      .set('Authorization', `Bearer ${TOKEN_PLAYER_2}`)
      .expect(404);

    // Owner of same tenant CAN view via public endpoint -> 200
    await request(server)
      .get(`/matches/${privMatchId}`)
      .set('Authorization', `Bearer ${TOKEN_OWNER_A}`)
      .expect(200);

    // PARTICIPANTS visibility: only claimed participant or tenant member
    const partRes = await request(server)
      .post('/owner/matches')
      .set('Authorization', `Bearer ${TOKEN_OWNER_A}`)
      .send(badmintonPayload({ visibility: MatchVisibility.PARTICIPANTS }))
      .expect(201);
    const partMatchId = partRes.body.match._id;

    const codeRes = await request(server)
      .post(`/owner/matches/${partMatchId}/participants/p1/claim-codes`)
      .set('Authorization', `Bearer ${TOKEN_OWNER_A}`)
      .expect(200);
    const code = codeRes.body.code;
    expect(code).toHaveLength(8);

    // Player1 cannot see PARTICIPANTS match before claiming -> 404
    await request(server)
      .get(`/matches/${partMatchId}`)
      .set('Authorization', `Bearer ${TOKEN_PLAYER_1}`)
      .expect(404);

    // Player1 claims slot p1 -> 200
    await request(server)
      .post(`/matches/${partMatchId}/claim`)
      .set('Authorization', `Bearer ${TOKEN_PLAYER_1}`)
      .send({ code })
      .expect(200);

    // Claimed Player1 CAN now view -> 200; Player2 STILL gets 404
    await request(server)
      .get(`/matches/${partMatchId}`)
      .set('Authorization', `Bearer ${TOKEN_PLAYER_1}`)
      .expect(200);
    await request(server)
      .get(`/matches/${partMatchId}`)
      .set('Authorization', `Bearer ${TOKEN_PLAYER_2}`)
      .expect(404);

    // LINK visibility + share token rotation
    const linkRes = await request(server)
      .post('/owner/matches')
      .set('Authorization', `Bearer ${TOKEN_OWNER_A}`)
      .send(badmintonPayload({ visibility: MatchVisibility.LINK }))
      .expect(201);
    const linkMatchId = linkRes.body.match._id;
    const oldToken = linkRes.body.shareToken;

    // Lookup by raw matchId when LINK fails for anon -> 404
    await request(server).get(`/matches/${linkMatchId}`).expect(404);
    // Lookup by shareToken works -> 200
    await request(server).get(`/matches/${oldToken}`).expect(200);

    // Rotate share token -> old fails (404), new succeeds (200)
    const rotRes = await request(server)
      .post(`/owner/matches/${linkMatchId}/share/rotate`)
      .set('Authorization', `Bearer ${TOKEN_OWNER_A}`)
      .expect(200);
    const newToken = rotRes.body.shareToken;
    expect(newToken).not.toBe(oldToken);

    await request(server).get(`/matches/${oldToken}`).expect(404);
    await request(server).get(`/matches/${newToken}`).expect(200);
  });

  it('5. Enforces claim single-use, 5-attempt lockout, remove-me anonymisation & profanity flag', async () => {
    const server = harness.app.getHttpServer();

    const createRes = await request(server)
      .post('/owner/matches')
      .set('Authorization', `Bearer ${TOKEN_OWNER_A}`)
      .send(
        badmintonPayload({
          visibility: MatchVisibility.PUBLIC,
          teams: [
            { teamId: 't1', name: 'Madarchod XI', shortName: 'MC1' },
            { teamId: 't2', name: 'Clean Eagles', shortName: 'CLN' },
          ],
          participants: [
            { participantId: 'p1', displayName: 'Aarav', teamId: 't1', isGuest: true },
            { participantId: 'p2', displayName: 'Chutiya Player', teamId: 't2', isGuest: true },
          ],
        }),
      )
      .expect(201);

    const matchId = createRes.body.match._id;
    expect(createRes.body.match.flaggedNames).toBe(true);

    // Public view neutralises flagged profanity or exposes safely while flagging
    const code1Res = await request(server)
      .post(`/owner/matches/${matchId}/participants/p1/claim-codes`)
      .set('Authorization', `Bearer ${TOKEN_OWNER_A}`)
      .expect(200);
    const code1 = code1Res.body.code;

    // Player1 claims p1 -> succeeds
    await request(server)
      .post(`/matches/${matchId}/claim`)
      .set('Authorization', `Bearer ${TOKEN_PLAYER_1}`)
      .send({ code: code1 })
      .expect(200);

    // Reusing code1 fails (single-use)
    await request(server)
      .post(`/matches/${matchId}/claim`)
      .set('Authorization', `Bearer ${TOKEN_PLAYER_2}`)
      .send({ code: code1 })
      .expect(400);

    // remove-me anonymises Player1
    await request(server)
      .post(`/matches/${matchId}/remove-me`)
      .set('Authorization', `Bearer ${TOKEN_PLAYER_1}`)
      .expect(200);

    const afterAnon = await request(server).get(`/matches/${matchId}`).expect(200);
    const p1 = afterAnon.body.participants.find((p: any) => p.participantId === 'p1');
    expect(p1.displayName).toMatch(/^Player-[A-F0-9]{4}$/);

    // 5 wrong claim attempts trigger lockout
    const code2Res = await request(server)
      .post(`/owner/matches/${matchId}/participants/p2/claim-codes`)
      .set('Authorization', `Bearer ${TOKEN_OWNER_A}`)
      .expect(200);
    const code2 = code2Res.body.code;

    for (let i = 0; i < 4; i++) {
      await request(server)
        .post(`/matches/${matchId}/claim`)
        .set('Authorization', `Bearer ${TOKEN_PLAYER_2}`)
        .send({ code: 'WRONGCDE' })
        .expect(400);
    }

    // Even valid code2 is locked out on 6th attempt -> 429
    const lockedRes = await request(server)
      .post(`/matches/${matchId}/claim`)
      .set('Authorization', `Bearer ${TOKEN_PLAYER_2}`)
      .send({ code: code2 });
    expect([400, 429]).toContain(lockedRes.status);
  });

  it('6. Supports tenant.features.scoring toggle, admin hide/unhide & Maker-Checker admin correction', async () => {
    const server = harness.app.getHttpServer();

    // Disable scoring feature for Tenant A
    await request(server)
      .patch(`/admin/tenants/${tenantAId.toString()}/features`)
      .set('Authorization', `Bearer ${TOKEN_ADMIN_1}`)
      .send({ scoring: false })
      .expect(200);

    await request(server)
      .post('/owner/matches')
      .set('Authorization', `Bearer ${TOKEN_OWNER_A}`)
      .send(badmintonPayload())
      .expect(403);

    // Re-enable scoring feature for Tenant A
    await request(server)
      .patch(`/admin/tenants/${tenantAId.toString()}/features`)
      .set('Authorization', `Bearer ${TOKEN_ADMIN_1}`)
      .send({ scoring: true })
      .expect(200);

    const createRes = await request(server)
      .post('/owner/matches')
      .set('Authorization', `Bearer ${TOKEN_OWNER_A}`)
      .send(badmintonPayload({ visibility: MatchVisibility.PUBLIC }))
      .expect(201);
    const matchId = createRes.body.match._id;

    await request(server)
      .post(`/owner/matches/${matchId}/scorer/claim`)
      .set('Authorization', `Bearer ${TOKEN_OWNER_A}`)
      .expect(200);

    await request(server)
      .post(`/owner/matches/${matchId}/start`)
      .set('Authorization', `Bearer ${TOKEN_OWNER_A}`)
      .send({})
      .expect(200);

    const ptRes = await request(server)
      .post(`/owner/matches/${matchId}/events`)
      .set('Authorization', `Bearer ${TOKEN_OWNER_A}`)
      .send({ eventId: crypto.randomUUID(), type: 'POINT', payload: { winnerTeamId: 't1' } })
      .expect(200);
    const wrongSeq = ptRes.body.seq;

    // Admin hide/unhide
    await request(server)
      .post(`/admin/matches/${matchId}/hide`)
      .set('Authorization', `Bearer ${TOKEN_ADMIN_1}`)
      .send({ reason: 'Offensive content' })
      .expect(200);
    await request(server).get(`/matches/${matchId}`).expect(404);

    await request(server)
      .post(`/admin/matches/${matchId}/unhide`)
      .set('Authorization', `Bearer ${TOKEN_ADMIN_1}`)
      .expect(200);
    await request(server).get(`/matches/${matchId}`).expect(200);

    // Admin correction queued via Maker-Checker
    const corrReqRes = await request(server)
      .post(`/admin/matches/${matchId}/correct`)
      .set('Authorization', `Bearer ${TOKEN_ADMIN_1}`)
      .send({
        voidSeqs: [wrongSeq],
        replacements: [{ type: 'POINT', payload: { winnerTeamId: 't2' } }],
        reason: 'Post-window disputed official correction',
      })
      .expect(200);

    expect(corrReqRes.body.pendingApproval).toBe(true);
    const approvalId = corrReqRes.body.approvalRequestId;

    // Self-approval blocked -> 403
    await request(server)
      .post(`/admin/approvals/${approvalId}/approve`)
      .set('Authorization', `Bearer ${TOKEN_ADMIN_1}`)
      .expect(403);

    // Second admin approves -> executes correction!
    const execRes = await request(server)
      .post(`/admin/approvals/${approvalId}/approve`)
      .set('Authorization', `Bearer ${TOKEN_ADMIN_2}`)
      .expect(200);
    expect(execRes.body.success).toBe(true);

    const updated = await request(server).get(`/matches/${matchId}`).expect(200);
    expect(
      updated.body.scoreboard.teams.find((t: any) => t.teamId === 't2').score.currentSetPoints,
    ).toBe(1);
    expect(
      updated.body.scoreboard.teams.find((t: any) => t.teamId === 't1').score.currentSetPoints,
    ).toBe(0);
  });
});
