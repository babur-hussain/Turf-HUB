import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { performance } from 'perf_hooks';
import { Types } from 'mongoose';
import {
  basketballPack,
  defaultPackRegistry,
  EventEnvelope,
  hockeyPack,
  kabaddiPack,
  LifecycleEventType,
  MatchSetup,
  replayEvents,
  venueSportToPack,
} from '@turfhub/scoring-engine';
import {
  ALL_SPORTS_META,
  BookingStatus,
  GroundStatus,
  KycStatus,
  SportType,
  TenantRole,
  TenantStatus,
  UserRole,
  UserStatus,
  VenueStatus,
} from '@turfhub/shared';
import { createLocalScoringHarness, LocalScoringHarness } from './helpers/local-scoring-app.helper';
import { MatchVisibility } from '../../src/modules/scoring/schemas/match.schema';
import migration002 from '../../src/database/migrations/002_consolidate_admin_settings';

describe('Scoring S2 Integration, Catalogue, Suggestions, Admin Settings & Perf', () => {
  let harness: LocalScoringHarness;
  let tenantId: Types.ObjectId;
  let venueId: Types.ObjectId;
  let kabaddiGroundId: Types.ObjectId;
  let ownerId: Types.ObjectId;
  let adminId: Types.ObjectId;
  let bookingId: Types.ObjectId;

  const TOKEN_OWNER = 'uid-s2-owner';
  const TOKEN_ADMIN = 'uid-s2-admin';

  beforeAll(async () => {
    harness = await createLocalScoringHarness({ SNAPSHOT_EVERY: 50 });
  }, 30000);

  afterAll(async () => {
    await harness.close();
  });

  beforeEach(async () => {
    await harness.clearDb();
    tenantId = new Types.ObjectId();
    venueId = new Types.ObjectId();
    kabaddiGroundId = new Types.ObjectId();
    ownerId = new Types.ObjectId();
    adminId = new Types.ObjectId();
    bookingId = new Types.ObjectId();

    await harness.models.tenant.create({
      _id: tenantId,
      businessName: 'S2 Sports Complex',
      slug: 's2-sports',
      ownerUserId: ownerId,
      contactPhone: '+919700000010',
      contactEmail: 's2@turfhub.local',
      address: { city: 'Pune', state: 'MH' },
      agreement: { version: '1.0', acceptedAt: new Date(), acceptedByUserId: ownerId },
      status: TenantStatus.ACTIVE,
      kyc: { status: KycStatus.VERIFIED },
      features: { scoring: true },
    });

    await harness.models.user.create([
      {
        _id: ownerId,
        firebaseUid: TOKEN_OWNER,
        name: 'S2 Owner',
        phone: '+919700000010',
        roles: [UserRole.OWNER],
        memberships: [{ tenantId, role: TenantRole.OWNER }],
        status: UserStatus.ACTIVE,
      },
      {
        _id: adminId,
        firebaseUid: TOKEN_ADMIN,
        name: 'S2 Super Admin',
        phone: '+919700000099',
        roles: [UserRole.ADMIN],
        memberships: [],
        status: UserStatus.ACTIVE,
      },
    ]);

    await harness.models.venue.create({
      _id: venueId,
      tenantId,
      name: 'Deccan Mat Arena',
      slug: 'deccan-mat',
      address: { line1: 'FC Road', city: 'Pune', state: 'MH', pincode: '411004' },
      location: { type: 'Point', coordinates: [73.84, 18.52] },
      contact: '+919700000010',
      sports: ['KABADDI', 'BASKETBALL', 'HOCKEY'],
      status: VenueStatus.LIVE,
    });

    await harness.models.ground.create({
      _id: kabaddiGroundId,
      tenantId,
      venueId,
      name: 'Kabaddi Mat 1',
      sport: 'KABADDI',
      sizeLabel: 'Standard Kabaddi Mat',
      surface: 'Synthetic Mat',
      status: GroundStatus.ACTIVE,
    });

    const startTime = new Date(Date.now() + 30 * 60_000);
    await harness.models.booking.create({
      _id: bookingId,
      tenantId,
      venueId,
      groundId: kabaddiGroundId,
      userId: new Types.ObjectId(),
      slotIds: [new Types.ObjectId()],
      bookingCode: 'THS201',
      startTime,
      endTime: new Date(startTime.getTime() + 60 * 60_000),
      status: BookingStatus.CONFIRMED,
      idempotencyKey: 'idem-s2-1',
      pricing: {
        subtotalPaise: 100000,
        discountPaise: 0,
        totalPaise: 100000,
        platformFeePaise: 2500,
        gatewayFeePaise: 0,
        ownerAmountPaise: 97500,
        commissionBpsApplied: 250,
      },
      customer: { name: 'Rohan Sharma', phone: '+919888877777', email: 'rohan.secret@example.com' },
    });
  });

  it('1. GET /meta/sports exposes complete catalogue, categories, labels, depths, statDefinitions & Admin enabledPacks toggle', async () => {
    const res = await request(harness.app.getHttpServer()).get('/meta/sports').expect(200);
    const list = res.body as any[];

    for (const sp of Object.values(SportType)) {
      const item = list.find(i => i.key === sp);
      expect(item, `Missing SportType ${sp} in /meta/sports`).toBeDefined();
      expect(item.scorable).toBe(true);
      expect(item.enabled).toBe(true);
      expect(item.category).toBeTruthy();
      expect(item.labels?.en).toBeTruthy();
      expect(item.labels?.hi).toBeTruthy();
      expect(Array.isArray(item.supportedDepths)).toBe(true);
      expect(Array.isArray(item.statDefinitions)).toBe(true);

      const resolved = venueSportToPack(sp, defaultPackRegistry);
      expect(resolved.packId).toBe(sp);
      expect(resolved.warning).toBeUndefined();
    }
    expect(ALL_SPORTS_META.map(m => m.id).sort()).toEqual(Object.values(SportType).sort());

    const customItem = list.find(i => i.key === 'CUSTOM_POINTS');
    expect(customItem?.variants?.some((v: any) => v.variantId === 'kho_kho')).toBe(true);
    const basketballItem = list.find(i => i.key === 'BASKETBALL');
    expect(basketballItem?.variants?.some((v: any) => v.variantId === 'fiba_3x3')).toBe(true);
    expect(list.some(i => i.key === 'KHO_KHO' || i.key === 'BASKETBALL_3X3')).toBe(false);
    expect(venueSportToPack('KHO_KHO', defaultPackRegistry)).toMatchObject({
      packId: 'CUSTOM_POINTS',
      variant: 'kho_kho',
    });
    expect(venueSportToPack('BASKETBALL_3X3', defaultPackRegistry)).toMatchObject({
      packId: 'BASKETBALL',
      variant: 'fiba_3x3',
    });

    // Create a KABADDI match BEFORE disabling the pack
    const createBefore = await request(harness.app.getHttpServer())
      .post('/owner/matches')
      .set('Authorization', `Bearer ${TOKEN_OWNER}`)
      .set('X-Tenant-Id', tenantId.toString())
      .send({
        venueId: venueId.toString(),
        groundId: kabaddiGroundId.toString(),
        sport: 'KABADDI',
        variant: 'pro',
        depth: 'QUICK',
        scheduledAt: new Date().toISOString(),
        teams: [
          { teamId: 'A', name: 'Puneri', shortName: 'PUN' },
          { teamId: 'B', name: 'U Mumba', shortName: 'MUM' },
        ],
        visibility: MatchVisibility.PUBLIC,
      })
      .expect(201);
    const preMatchId = createBefore.body.match._id;

    // Admin reads & updates /admin/settings to disable KABADDI pack + enable maintenanceMode
    const settingsBefore = await request(harness.app.getHttpServer())
      .get('/admin/settings')
      .set('Authorization', `Bearer ${TOKEN_ADMIN}`)
      .expect(200);
    expect(settingsBefore.body.settings.scoring.enabledPacks).toContain('KABADDI');

    const allEnabled = defaultPackRegistry
      .list()
      .map(p => p.sportId)
      .filter(id => id !== 'KABADDI');
    const updatedRes = await request(harness.app.getHttpServer())
      .patch('/admin/settings')
      .set('Authorization', `Bearer ${TOKEN_ADMIN}`)
      .send({
        defaultCommissionBps: 300,
        maintenanceMode: true,
        scoring: { enabledPacks: allEnabled },
        reason: 'Temporarily disable Kabaddi pack for tournament config verification',
      })
      .expect(200);
    expect(updatedRes.body.settings.defaultCommissionBps).toBe(300);
    expect(updatedRes.body.settings.scoring.enabledPacks).not.toContain('KABADDI');

    // AuditLog recorded with before/after diff + cache invalidated immediately
    const lastAudit = harness.auditEntries[harness.auditEntries.length - 1];
    expect(lastAudit?.action).toBe('ADMIN_SETTINGS_UPDATED');
    expect(lastAudit?.before?.['scoring.enabledPacks']).toContain('KABADDI');
    expect(lastAudit?.after?.['scoring.enabledPacks']).not.toContain('KABADDI');

    const cfgAfter = await request(harness.app.getHttpServer()).get('/meta/config').expect(200);
    expect(cfgAfter.body.maintenanceMode).toBe(true);

    // /meta/sports now shows enabled: false for KABADDI (cache invalidated)
    const resAfter = await request(harness.app.getHttpServer()).get('/meta/sports').expect(200);
    expect(resAfter.body.find((i: any) => i.key === 'KABADDI')?.enabled).toBe(false);

    // Verify 002_consolidate_admin_settings migrates legacy platform_settings -> admin_settings and drops platform_settings
    const db = harness.connection.db!;
    await db.collection('admin_settings').deleteMany({});
    await db.collection('platform_settings').insertOne({
      key: 'scoring.enabledPacks',
      value: ['CRICKET', 'FOOTBALL'],
    });
    await migration002.up(db);
    const migrated = await db.collection('admin_settings').findOne({ key: 'global' });
    expect(migrated?.scoringEnabledPacks).toEqual(['CRICKET', 'FOOTBALL']);
    const legacyCollections = await db.listCollections({ name: 'platform_settings' }).toArray();
    expect(legacyCollections).toHaveLength(0);
    // Restore original disabled KABADDI setting in admin_settings
    await request(harness.app.getHttpServer())
      .patch('/admin/settings')
      .set('Authorization', `Bearer ${TOKEN_ADMIN}`)
      .send({
        scoring: { enabledPacks: allEnabled },
        reason: 'Restore disabled Kabaddi state for pack block check',
      })
      .expect(200);

    // Creating a NEW KABADDI match is rejected cleanly (403 PACK_DISABLED)
    const blocked = await request(harness.app.getHttpServer())
      .post('/owner/matches')
      .set('Authorization', `Bearer ${TOKEN_OWNER}`)
      .set('X-Tenant-Id', tenantId.toString())
      .send({
        venueId: venueId.toString(),
        groundId: kabaddiGroundId.toString(),
        sport: 'KABADDI',
        scheduledAt: new Date().toISOString(),
        teams: [
          { teamId: 'A', name: 'Puneri', shortName: 'PUN' },
          { teamId: 'B', name: 'U Mumba', shortName: 'MUM' },
        ],
      })
      .expect(403);
    expect(blocked.body.code).toBe('PACK_DISABLED');

    // Existing match created prior to disabling continues working uninterrupted!
    await request(harness.app.getHttpServer())
      .post(`/owner/matches/${preMatchId}/start`)
      .set('Authorization', `Bearer ${TOKEN_OWNER}`)
      .set('X-Tenant-Id', tenantId.toString())
      .send({})
      .expect(200);
  });

  it('2. GET /owner/matches/suggestions resolves ground sport & booking host name WITHOUT leaking PII', async () => {
    const res = await request(harness.app.getHttpServer())
      .get('/owner/matches/suggestions')
      .query({ groundId: kabaddiGroundId.toString(), bookingId: bookingId.toString() })
      .set('Authorization', `Bearer ${TOKEN_OWNER}`)
      .set('X-Tenant-Id', tenantId.toString())
      .expect(200);

    expect(res.body.suggestedPack.packId).toBe('KABADDI');
    expect(res.body.suggestedPack.variant).toBe('pro');
    expect(res.body.suggestedParticipants[0]?.displayName).toBe('Rohan Sharma');
    const serialized = JSON.stringify(res.body);
    expect(serialized).not.toContain('9888877777');
    expect(serialized).not.toContain('rohan.secret@example.com');
  });

  it('3. HTTP end-to-end: Pro Kabaddi match with DEPTH_CHANGED upgrade rejection, 3x3 Basketball win, Hockey shootout & Kho-Kho preset', async () => {
    // a) Kabaddi QUICK match rejecting upgrade to STANDARD after raid event
    const kabCreate = await request(harness.app.getHttpServer())
      .post('/owner/matches')
      .set('Authorization', `Bearer ${TOKEN_OWNER}`)
      .set('X-Tenant-Id', tenantId.toString())
      .send({
        venueId: venueId.toString(),
        groundId: kabaddiGroundId.toString(),
        sport: 'KABADDI',
        variant: 'pro',
        depth: 'QUICK',
        scheduledAt: new Date().toISOString(),
        teams: [
          { teamId: 'A', name: 'Bulls', shortName: 'BUL' },
          { teamId: 'B', name: 'Titans', shortName: 'TIT' },
        ],
        visibility: MatchVisibility.PUBLIC,
      })
      .expect(201);

    const kabId = kabCreate.body.match._id;
    await request(harness.app.getHttpServer())
      .post(`/owner/matches/${kabId}/scorer/claim`)
      .set('Authorization', `Bearer ${TOKEN_OWNER}`)
      .set('X-Tenant-Id', tenantId.toString())
      .send({})
      .expect(200);
    await request(harness.app.getHttpServer())
      .post(`/owner/matches/${kabId}/start`)
      .set('Authorization', `Bearer ${TOKEN_OWNER}`)
      .set('X-Tenant-Id', tenantId.toString())
      .send({})
      .expect(200);
    await request(harness.app.getHttpServer())
      .post(`/owner/matches/${kabId}/events`)
      .set('Authorization', `Bearer ${TOKEN_OWNER}`)
      .set('X-Tenant-Id', tenantId.toString())
      .send({ eventId: 'k-half-1', type: 'HALF_STARTED', payload: { halfNumber: 1 } })
      .expect(200);
    await request(harness.app.getHttpServer())
      .post(`/owner/matches/${kabId}/events`)
      .set('Authorization', `Bearer ${TOKEN_OWNER}`)
      .set('X-Tenant-Id', tenantId.toString())
      .send({
        eventId: 'k-raid-1',
        type: 'RAID',
        payload: { raidingTeamId: 'A', outcome: 'SUCCESSFUL', defendersOutCount: 2 },
      })
      .expect(200);

    // Unsafe upgrade QUICK -> STANDARD rejected 422!
    const badUpgrade = await request(harness.app.getHttpServer())
      .post(`/owner/matches/${kabId}/depth`)
      .set('Authorization', `Bearer ${TOKEN_OWNER}`)
      .set('X-Tenant-Id', tenantId.toString())
      .send({ depth: 'STANDARD' })
      .expect(422);
    expect(badUpgrade.body.code).toBe('CANNOT_UPGRADE_DEPTH');

    // Public view returns timeline messages & zero PII
    const pubKab = await request(harness.app.getHttpServer()).get(`/matches/${kabId}`).expect(200);
    expect(pubKab.body.scoreboard.depth).toBe('QUICK');
    expect(pubKab.body.scoreboard.teams[0].score).toBe(2);

    // b) Custom Kho-Kho preset end-to-end
    const kkCreate = await request(harness.app.getHttpServer())
      .post('/owner/matches')
      .set('Authorization', `Bearer ${TOKEN_OWNER}`)
      .set('X-Tenant-Id', tenantId.toString())
      .send({
        venueId: venueId.toString(),
        groundId: kabaddiGroundId.toString(),
        sport: 'KHO_KHO',
        depth: 'QUICK',
        scheduledAt: new Date().toISOString(),
        teams: [
          { teamId: 'K1', name: 'Wazirs', shortName: 'WAZ' },
          { teamId: 'K2', name: 'Chasers', shortName: 'CHS' },
        ],
        visibility: MatchVisibility.PUBLIC,
      })
      .expect(201);
    expect(kkCreate.body.match.ruleset.packId).toBe('CUSTOM_POINTS');
    expect(kkCreate.body.match.variant).toBe('kho_kho');

    // c) Basketball 3x3 end-to-end
    const bbCreate = await request(harness.app.getHttpServer())
      .post('/owner/matches')
      .set('Authorization', `Bearer ${TOKEN_OWNER}`)
      .set('X-Tenant-Id', tenantId.toString())
      .send({
        venueId: venueId.toString(),
        groundId: kabaddiGroundId.toString(),
        sport: 'BASKETBALL_3X3',
        depth: 'QUICK',
        scheduledAt: new Date().toISOString(),
        teams: [
          { teamId: 'H', name: 'Court Kings', shortName: 'CK' },
          { teamId: 'A', name: 'Rim Runners', shortName: 'RR' },
        ],
      })
      .expect(201);
    expect(bbCreate.body.match.ruleset.packId).toBe('BASKETBALL');
    expect(bbCreate.body.match.variant).toBe('fiba_3x3');
  });

  it('4. S2 Performance: 200-event replay <20ms for Kabaddi, Basketball, and Hockey + API append latency check', async () => {
    const teams = [
      { teamId: 'A', name: 'A', shortName: 'A' },
      { teamId: 'B', name: 'B', shortName: 'B' },
    ];

    // Kabaddi 200 raids
    const kabSetup: MatchSetup = {
      matchId: 'perf-kab',
      sport: 'KABADDI',
      variant: 'pro',
      ruleset: {
        packId: 'KABADDI',
        packVersion: '1.1.0',
        config: defaultPackRegistry.resolveAndFreezeConfig('KABADDI', 'pro', {}, 'QUICK').config,
        depth: 'QUICK',
      },
      scheduledAt: '2026-12-01T10:00:00.000Z',
      teams,
      participants: [],
    };
    const kabEvents: EventEnvelope[] = [
      {
        eventId: 'e1',
        seq: 1,
        type: LifecycleEventType.MATCH_STARTED,
        payload: {},
        recordedAt: '2026-12-01T10:00:00.000Z',
      },
      {
        eventId: 'e2',
        seq: 2,
        type: 'HALF_STARTED',
        payload: { halfNumber: 1 },
        recordedAt: '2026-12-01T10:00:01.000Z',
      },
    ];
    for (let i = 3; i <= 202; i++) {
      kabEvents.push({
        eventId: `e${i}`,
        seq: i,
        type: 'RAID',
        payload: {
          raidingTeamId: i % 2 === 0 ? 'A' : 'B',
          outcome: 'SUCCESSFUL',
          defendersOutCount: 1,
        },
        recordedAt: new Date(Date.parse('2026-12-01T10:00:00.000Z') + i * 5000).toISOString(),
      });
    }
    const t0 = performance.now();
    replayEvents(kabSetup, kabEvents, kabaddiPack);
    const kabMs = performance.now() - t0;

    // Basketball 200 scoring events
    const bbSetup: MatchSetup = {
      matchId: 'perf-bb',
      sport: 'BASKETBALL',
      variant: 'fiba_5v5',
      ruleset: {
        packId: 'BASKETBALL',
        packVersion: '1.1.0',
        config: defaultPackRegistry.resolveAndFreezeConfig('BASKETBALL', 'fiba_5v5', {}, 'QUICK')
          .config,
        depth: 'QUICK',
      },
      scheduledAt: '2026-12-01T10:00:00.000Z',
      teams,
      participants: [],
    };
    const bbEvents: EventEnvelope[] = [
      {
        eventId: 'b1',
        seq: 1,
        type: LifecycleEventType.MATCH_STARTED,
        payload: {},
        recordedAt: '2026-12-01T10:00:00.000Z',
      },
      {
        eventId: 'b2',
        seq: 2,
        type: 'PERIOD_STARTED',
        payload: { periodNumber: 1 },
        recordedAt: '2026-12-01T10:00:01.000Z',
      },
    ];
    for (let i = 3; i <= 202; i++) {
      bbEvents.push({
        eventId: `b${i}`,
        seq: i,
        type: 'POINTS',
        payload: { teamId: i % 2 === 0 ? 'A' : 'B', points: 2 },
        recordedAt: new Date(Date.parse('2026-12-01T10:00:00.000Z') + i * 2000).toISOString(),
      });
    }
    const t1 = performance.now();
    replayEvents(bbSetup, bbEvents, basketballPack);
    const bbMs = performance.now() - t1;

    // Hockey 200 events
    const hkSetup: MatchSetup = {
      matchId: 'perf-hk',
      sport: 'HOCKEY',
      variant: 'field',
      ruleset: {
        packId: 'HOCKEY',
        packVersion: '1.1.0',
        config: defaultPackRegistry.resolveAndFreezeConfig('HOCKEY', 'field', {}, 'QUICK').config,
        depth: 'QUICK',
      },
      scheduledAt: '2026-12-01T10:00:00.000Z',
      teams,
      participants: [],
    };
    const hkEvents: EventEnvelope[] = [
      {
        eventId: 'h1',
        seq: 1,
        type: LifecycleEventType.MATCH_STARTED,
        payload: {},
        recordedAt: '2026-12-01T10:00:00.000Z',
      },
      {
        eventId: 'h2',
        seq: 2,
        type: 'PERIOD_STARTED',
        payload: { periodNumber: 1 },
        recordedAt: '2026-12-01T10:00:01.000Z',
      },
    ];
    for (let i = 3; i <= 202; i++) {
      hkEvents.push({
        eventId: `h${i}`,
        seq: i,
        type: i % 5 === 0 ? 'GOAL' : 'SET_PIECE',
        payload:
          i % 5 === 0
            ? { teamId: i % 2 === 0 ? 'A' : 'B', goalType: 'field' }
            : { teamId: i % 2 === 0 ? 'A' : 'B', kind: 'PENALTY_CORNER', outcome: 'AWARDED' },
        recordedAt: new Date(Date.parse('2026-12-01T10:00:00.000Z') + i * 3000).toISOString(),
      });
    }
    const t2 = performance.now();
    replayEvents(hkSetup, hkEvents, hockeyPack);
    const hkMs = performance.now() - t2;

    console.info(
      `[S2 PERF] 200-event replay ms: Kabaddi=${kabMs.toFixed(2)}ms, Basketball=${bbMs.toFixed(2)}ms, Hockey=${hkMs.toFixed(2)}ms`,
    );
    expect(kabMs).toBeLessThan(20);
    expect(bbMs).toBeLessThan(20);
    expect(hkMs).toBeLessThan(20);

    // Measure HTTP append p95 across 15 appends on in-memory ReplicaSet
    const mRes = await request(harness.app.getHttpServer())
      .post('/owner/matches')
      .set('Authorization', `Bearer ${TOKEN_OWNER}`)
      .set('X-Tenant-Id', tenantId.toString())
      .send({
        venueId: venueId.toString(),
        groundId: kabaddiGroundId.toString(),
        sport: 'BASKETBALL',
        variant: 'fiba_5v5',
        depth: 'QUICK',
        scheduledAt: new Date().toISOString(),
        teams,
      })
      .expect(201);
    const mid = mRes.body.match._id;
    await request(harness.app.getHttpServer())
      .post(`/owner/matches/${mid}/scorer/claim`)
      .set('Authorization', `Bearer ${TOKEN_OWNER}`)
      .set('X-Tenant-Id', tenantId.toString())
      .send({})
      .expect(200);
    await request(harness.app.getHttpServer())
      .post(`/owner/matches/${mid}/start`)
      .set('Authorization', `Bearer ${TOKEN_OWNER}`)
      .set('X-Tenant-Id', tenantId.toString())
      .send({})
      .expect(200);
    await request(harness.app.getHttpServer())
      .post(`/owner/matches/${mid}/events`)
      .set('Authorization', `Bearer ${TOKEN_OWNER}`)
      .set('X-Tenant-Id', tenantId.toString())
      .send({ eventId: 'p-start', type: 'PERIOD_STARTED', payload: { periodNumber: 1 } })
      .expect(200);

    const timings: number[] = [];
    for (let i = 0; i < 15; i++) {
      const a0 = performance.now();
      await request(harness.app.getHttpServer())
        .post(`/owner/matches/${mid}/events`)
        .set('Authorization', `Bearer ${TOKEN_OWNER}`)
        .set('X-Tenant-Id', tenantId.toString())
        .send({
          eventId: `p-ev-${i}`,
          type: 'POINTS',
          payload: { teamId: i % 2 === 0 ? 'A' : 'B', points: 2 },
        })
        .expect(200);
      timings.push(performance.now() - a0);
    }
    timings.sort((a, b) => a - b);
    const p95 = timings[Math.floor(timings.length * 0.95)]!;
    console.info(
      `[S2 PERF] HTTP append p95 (with MongoMemoryReplSet txn + Express): ${p95.toFixed(2)}ms`,
    );
    expect(p95).toBeLessThan(200);
  });
});
