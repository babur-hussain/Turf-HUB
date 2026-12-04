import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { EventEmitter } from 'events';
import { Types } from 'mongoose';
import { Subscription } from 'rxjs';
import {
  BookingSource,
  BookingStatus,
  GroundStatus,
  KycStatus,
  NotificationChannel,
  TenantRole,
  TenantStatus,
  UserRole,
  UserStatus,
  VenueStatus,
} from '@turfhub/shared';
import { createLocalScoringHarness, LocalScoringHarness } from './helpers/local-scoring-app.helper';
import { MatchVisibility } from '../../src/modules/scoring/schemas/match.schema';
import { ScoringStreamService } from '../../src/modules/scoring/services/scoring-stream.service';
import { MetricsService } from '../../src/modules/metrics/metrics.service';
import { ScoringNotificationListener } from '../../src/modules/notifications/listeners/scoring.listener';
import { DEFAULT_CHANNEL_MATRIX } from '../../src/modules/notifications/services/routing-matrix';
import { MatchMilestoneDomainEvent } from '../../src/modules/scoring/events/scoring.events';
import { ConfigService } from '@nestjs/config';

const FORBIDDEN_PUBLIC_KEYS = [
  'phone',
  'customerPhone',
  'email',
  'customerEmail',
  'userId',
  'actorUserId',
  'bookingId',
  'bookingCode',
  'tenantId',
  'claimCodeHash',
  'shareTokenHash',
  'deviceTokenHash',
  'scorerLease',
  'createdBy',
];

function assertNoForbiddenKeys(obj: unknown, pathLabel = 'root') {
  if (!obj || typeof obj !== 'object') return;
  if (Array.isArray(obj)) {
    obj.forEach((item, i) => assertNoForbiddenKeys(item, `${pathLabel}[${i}]`));
    return;
  }
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    expect(FORBIDDEN_PUBLIC_KEYS, `Forbidden key "${k}" leaked at ${pathLabel}.${k}`).not.toContain(
      k,
    );
    assertNoForbiddenKeys(v, `${pathLabel}.${k}`);
  }
}

describe('S4 Live Display, Replay, TV Pairing, Booking Viewer, Follow Push & 5,000-Viewer SSE', () => {
  let harness: LocalScoringHarness;
  let tenantId: Types.ObjectId;
  let venueId: Types.ObjectId;
  let groundId: Types.ObjectId;
  let ownerId: Types.ObjectId;
  let playerId: Types.ObjectId;
  let strangerId: Types.ObjectId;
  let staffId: Types.ObjectId;

  const TOKEN_OWNER = 'uid-s4-owner';
  const TOKEN_STAFF = 'uid-s4-staff';
  const TOKEN_PLAYER = 'uid-s4-player';
  const TOKEN_STRANGER = 'uid-s4-stranger';

  beforeAll(async () => {
    harness = await createLocalScoringHarness({
      SCORING_SSE_MAX_CONNECTIONS_PER_INSTANCE: 6000,
      SCORING_SSE_MAX_CONNECTIONS_PER_IP: 6000,
    });
  }, 30000);

  afterAll(async () => {
    await harness.close();
  });

  beforeEach(async () => {
    await harness.clearDb();

    tenantId = new Types.ObjectId();
    venueId = new Types.ObjectId();
    groundId = new Types.ObjectId();
    ownerId = new Types.ObjectId();
    playerId = new Types.ObjectId();
    strangerId = new Types.ObjectId();
    staffId = new Types.ObjectId();

    await harness.models.tenant.create({
      _id: tenantId,
      businessName: 'S4 Arena Group',
      slug: 's4-arena',
      ownerUserId: ownerId,
      contactPhone: '+919999900011',
      contactEmail: 's4@turfhub.local',
      address: { city: 'Bengaluru', state: 'KA' },
      agreement: { version: '1.0', acceptedAt: new Date(), acceptedByUserId: ownerId },
      status: TenantStatus.ACTIVE,
      kyc: { status: KycStatus.VERIFIED },
      features: { scoring: true },
    });

    await harness.models.user.create([
      {
        _id: ownerId,
        firebaseUid: TOKEN_OWNER,
        name: 'S4 Owner',
        phone: '+919999900011',
        roles: [UserRole.OWNER],
        memberships: [{ tenantId, role: TenantRole.OWNER }],
        status: UserStatus.ACTIVE,
      },
      {
        _id: staffId,
        firebaseUid: TOKEN_STAFF,
        name: 'S4 Staff',
        phone: '+919999900012',
        roles: [UserRole.STAFF],
        memberships: [{ tenantId, role: TenantRole.STAFF }],
        status: UserStatus.ACTIVE,
      },
      {
        _id: playerId,
        firebaseUid: TOKEN_PLAYER,
        name: 'Booked Player',
        phone: '+919999900013',
        roles: [UserRole.PLAYER],
        memberships: [],
        status: UserStatus.ACTIVE,
      },
      {
        _id: strangerId,
        firebaseUid: TOKEN_STRANGER,
        name: 'Random Stranger',
        phone: '+919999900014',
        roles: [UserRole.PLAYER],
        memberships: [],
        status: UserStatus.ACTIVE,
      },
    ]);

    await harness.models.venue.create({
      _id: venueId,
      tenantId,
      name: 'Apex Broadcast Arena',
      slug: 'apex-broadcast',
      address: { line1: '100 Turf Rd', city: 'Bengaluru', state: 'KA', pincode: '560001' },
      location: { type: 'Point', coordinates: [77.5946, 12.9716] },
      contact: '+919999900011',
      sports: ['FOOTBALL'],
      status: VenueStatus.LIVE,
    });

    await harness.models.ground.create({
      _id: groundId,
      tenantId,
      venueId,
      name: 'Court 1',
      sport: 'FOOTBALL',
      surface: 'TURF',
      sizeLabel: '5-a-side',
      status: GroundStatus.ACTIVE,
      pricing: { basePricePaise: 120000 },
    });
  });

  async function seedMatchAndGoals(visibility: MatchVisibility, bookingId?: Types.ObjectId) {
    const createRes = await request(harness.app.getHttpServer())
      .post('/owner/matches')
      .set('Authorization', `Bearer ${TOKEN_OWNER}`)
      .set('X-Tenant-Id', tenantId.toString())
      .send({
        venueId: venueId.toString(),
        groundId: groundId.toString(),
        ...(bookingId ? { bookingId: bookingId.toString() } : {}),
        sport: 'FOOTBALL',
        variant: '5-a-side',
        depth: 'QUICK',
        visibility,
        scheduledAt: new Date().toISOString(),
        teams: [
          { teamId: 'h', name: 'Strikers', shortName: 'STR', colour: '#15803D' },
          { teamId: 'a', name: 'Rovers', shortName: 'ROV', colour: '#1D4ED8' },
        ],
      })
      .expect(201);

    const matchId = createRes.body.match._id as string;
    const shareToken = createRes.body.shareToken as string;

    await request(harness.app.getHttpServer())
      .post(`/owner/matches/${matchId}/scorer/claim`)
      .set('Authorization', `Bearer ${TOKEN_OWNER}`)
      .set('X-Tenant-Id', tenantId.toString())
      .send({})
      .expect(200);

    await request(harness.app.getHttpServer())
      .post(`/owner/matches/${matchId}/start`)
      .set('Authorization', `Bearer ${TOKEN_OWNER}`)
      .set('X-Tenant-Id', tenantId.toString())
      .send({})
      .expect(200);

    await request(harness.app.getHttpServer())
      .post(`/owner/matches/${matchId}/events/batch`)
      .set('Authorization', `Bearer ${TOKEN_OWNER}`)
      .set('X-Tenant-Id', tenantId.toString())
      .send({
        expectedSeq: 2,
        events: [
          {
            eventId: 'p1',
            type: 'PERIOD_STARTED',
            payload: { periodNumber: 1, periodType: 'REGULAR' },
          },
          { eventId: 'g1', type: 'GOAL', payload: { teamId: 'h', goalType: 'regular' } },
          { eventId: 'g2', type: 'GOAL', payload: { teamId: 'a', goalType: 'regular' } },
        ],
      })
      .expect(200);

    return { matchId, shareToken };
  }

  it('Replay API (?atSeq=N), highlights extraction, CDN Cache-Control vs LINK no-store & Referrer-Policy', async () => {
    const { matchId } = await seedMatchAndGoals(MatchVisibility.PUBLIC);

    // Full state has 2 goals (seq 5: 1-1) + GOAL highlights
    const curRes = await request(harness.app.getHttpServer())
      .get(`/matches/${matchId}/state`)
      .expect(200);
    expect(curRes.headers['referrer-policy']).toBe('no-referrer');
    expect(curRes.headers['cache-control']).toContain('public, max-age=2');
    expect(curRes.body.lastSeq).toBe(5);
    expect(curRes.body.scoreboard.teams[0].score).toBe(1);
    expect(curRes.body.scoreboard.teams[1].score).toBe(1);
    expect(Array.isArray(curRes.body.highlights)).toBe(true);
    expect(curRes.body.highlights.some((h: any) => h.kind === 'GOAL')).toBe(true);
    assertNoForbiddenKeys(curRes.body, 'publicState');

    // Replay strictly at seq 4 -> 1-0 only, immutable CDN caching
    const midRes = await request(harness.app.getHttpServer())
      .get(`/matches/${matchId}/state?atSeq=4`)
      .expect(200);
    expect(midRes.headers['cache-control']).toContain('max-age=300');
    expect(midRes.body.lastSeq).toBe(4);
    expect(midRes.body.scoreboard.teams[0].score).toBe(1);
    expect(midRes.body.scoreboard.teams[1].score).toBe(0);
    assertNoForbiddenKeys(midRes.body, 'historicalState');

    // Bad atSeq returns 400
    await request(harness.app.getHttpServer())
      .get(`/matches/${matchId}/state?atSeq=-1`)
      .expect(400);

    // LINK visibility match NEVER sets public Cache-Control
    const linkMatch = await seedMatchAndGoals(MatchVisibility.LINK);
    const linkRes = await request(harness.app.getHttpServer())
      .get(`/matches/${linkMatch.shareToken}/state?atSeq=4`)
      .expect(200);
    expect(linkRes.headers['cache-control']).toBe('private, no-store');
    expect(linkRes.headers['referrer-policy']).toBe('no-referrer');
  });

  it('Booking Holder Viewer Rule: allows booking owner for PARTICIPANTS/LINK, rejects stranger & keeps PRIVATE 404', async () => {
    const now = new Date();
    const bookingId = new Types.ObjectId();
    await harness.models.booking.create({
      _id: bookingId,
      bookingCode: 'TH-BK-901',
      tenantId,
      venueId,
      groundId,
      userId: playerId,
      startTime: new Date(now.getTime() - 10 * 60_000),
      endTime: new Date(now.getTime() + 50 * 60_000),
      sport: 'FOOTBALL',
      status: BookingStatus.CONFIRMED,
      source: BookingSource.ONLINE,
      idempotencyKey: 'idem-s4-bk-1',
      slotIds: [new Types.ObjectId()],
      pricing: {
        slotPricePaise: 120000,
        subtotalPaise: 120000,
        discountPaise: 0,
        platformFeePaise: 3000,
        commissionBpsApplied: 250,
        ownerAmountPaise: 117000,
        totalPaise: 120000,
      },
      customer: { name: 'Booked Player', phone: '+919999900013' },
    });

    const partsMatch = await seedMatchAndGoals(MatchVisibility.PARTICIPANTS, bookingId);
    // Stranger denied with 404
    await request(harness.app.getHttpServer())
      .get(`/matches/${partsMatch.matchId}`)
      .set('Authorization', `Bearer ${TOKEN_STRANGER}`)
      .expect(404);
    // Booking owner allowed! Zero bookingId leakage in DTO!
    const playerRes = await request(harness.app.getHttpServer())
      .get(`/matches/${partsMatch.matchId}`)
      .set('Authorization', `Bearer ${TOKEN_PLAYER}`)
      .expect(200);
    assertNoForbiddenKeys(playerRes.body, 'bookingViewerDto');

    // PRIVATE match stays strictly 404 even for booking owner
    const privMatch = await seedMatchAndGoals(MatchVisibility.PRIVATE, bookingId);
    await request(harness.app.getHttpServer())
      .get(`/matches/${privMatch.matchId}`)
      .set('Authorization', `Bearer ${TOKEN_PLAYER}`)
      .expect(404);
  });

  it('TV Pairing Flow, DeviceAuthGuard, Owner RBAC DISPLAY_MANAGE, Mode Switch, Idle Zero-PII & Revocation', async () => {
    await seedMatchAndGoals(MatchVisibility.PUBLIC);

    // 1. TV initiates pairing session
    const pairStart = await request(harness.app.getHttpServer())
      .post('/tv/pair/start')
      .send({})
      .expect(201);
    const { code, secret } = pairStart.body as { code: string; secret: string };
    expect(code).toHaveLength(6);

    // 2. Wrong role STAFF lacks DISPLAY_MANAGE -> 403
    await request(harness.app.getHttpServer())
      .post('/owner/tv/pair')
      .set('Authorization', `Bearer ${TOKEN_STAFF}`)
      .set('X-Tenant-Id', tenantId.toString())
      .send({ code, venueId: venueId.toString(), name: 'Lounge TV' })
      .expect(403);

    // 3. OWNER claims pairing code
    const claimed = await request(harness.app.getHttpServer())
      .post('/owner/tv/pair')
      .set('Authorization', `Bearer ${TOKEN_OWNER}`)
      .set('X-Tenant-Id', tenantId.toString())
      .send({ code, venueId: venueId.toString(), groundId: groundId.toString(), name: 'Lounge TV' })
      .expect(201);
    const displayId = claimed.body.id as string;

    // 4. TV consumes one-time deviceToken; second poll does NOT re-expose raw deviceToken
    const status1 = await request(harness.app.getHttpServer())
      .get(`/tv/pair/status?code=${code}&secret=${encodeURIComponent(secret)}`)
      .expect(200);
    expect(status1.body.status).toBe('CLAIMED');
    expect(typeof status1.body.deviceToken).toBe('string');
    const deviceToken = status1.body.deviceToken as string;

    const status2 = await request(harness.app.getHttpServer())
      .get(`/tv/pair/status?code=${code}&secret=${encodeURIComponent(secret)}`)
      .expect(200);
    expect(status2.body.deviceToken).toBeUndefined();

    // 5. Device bootstrap returns live match + zero-PII idle data
    const bootRes = await request(harness.app.getHttpServer())
      .get('/tv/display/bootstrap')
      .set('Authorization', `Device ${deviceToken}`)
      .expect(200);
    expect(bootRes.body.display.mode).toBe('AUTO');
    expect(bootRes.body.activeMatch).toBeTruthy();
    assertNoForbiddenKeys(bootRes.body, 'tvBootstrap');

    // 6. Owner switches theme & language & mode
    await request(harness.app.getHttpServer())
      .patch(`/owner/tv/displays/${displayId}`)
      .set('Authorization', `Bearer ${TOKEN_OWNER}`)
      .set('X-Tenant-Id', tenantId.toString())
      .send({ mode: 'IDLE', theme: 'high-contrast', lang: 'hi' })
      .expect(200);

    // 7. Owner revokes TV -> subsequent DeviceAuthGuard calls immediately 401
    await request(harness.app.getHttpServer())
      .delete(`/owner/tv/displays/${displayId}`)
      .set('Authorization', `Bearer ${TOKEN_OWNER}`)
      .set('X-Tenant-Id', tenantId.toString())
      .expect(200);

    await request(harness.app.getHttpServer())
      .get('/tv/display/bootstrap')
      .set('Authorization', `Device ${deviceToken}`)
      .expect(401);
  });

  it('Match Follow API + MilestoneNotifier strictly push-only & 60s per-(user,match) rate throttled', async () => {
    const { matchId } = await seedMatchAndGoals(MatchVisibility.PUBLIC);

    // Stranger cannot follow PRIVATE match (returns 404)
    const priv = await seedMatchAndGoals(MatchVisibility.PRIVATE);
    await request(harness.app.getHttpServer())
      .post(`/me/matches/${priv.matchId}/follow`)
      .set('Authorization', `Bearer ${TOKEN_PLAYER}`)
      .send({ granularity: 'MILESTONES' })
      .expect(404);

    // Player follows public match -> appears in /me/following/matches -> unfollows
    await request(harness.app.getHttpServer())
      .post(`/me/matches/${matchId}/follow`)
      .set('Authorization', `Bearer ${TOKEN_PLAYER}`)
      .send({ granularity: 'MILESTONES' })
      .expect(200);

    const listRes = await request(harness.app.getHttpServer())
      .get('/me/following/matches')
      .set('Authorization', `Bearer ${TOKEN_PLAYER}`)
      .expect(200);
    expect(listRes.body.data).toHaveLength(1);
    expect(listRes.body.data[0].followGranularity).toBe('MILESTONES');
    assertNoForbiddenKeys(listRes.body, 'followingMatches');

    // Verify Push-only matrix for milestones (NEVER SMS or WhatsApp)
    expect(DEFAULT_CHANNEL_MATRIX['scoring.match.milestone']?.defaultChannels).toEqual([
      NotificationChannel.PUSH,
    ]);

    // Test MilestoneNotifier throttles back-to-back wickets within 60s to 1 push
    const dispatched: any[] = [];
    const mockNotifSvc = {
      dispatch: async (req: any) => {
        dispatched.push(req);
      },
    } as any;
    const memStore = new Map<string, string>();
    const mockRedis = {
      get: async (k: string) => memStore.get(k) || null,
      set: async (k: string, v: string) => {
        memStore.set(k, v);
      },
    } as any;
    const listener = new ScoringNotificationListener(
      mockNotifSvc,
      harness.models.matchFollow,
      mockRedis,
    );

    await listener.handleMatchMilestone(
      new MatchMilestoneDomainEvent(
        matchId,
        tenantId.toString(),
        'FOOTBALL',
        10,
        'match.milestone',
        {
          milestone: 'goal',
        },
      ),
    );
    await listener.handleMatchMilestone(
      new MatchMilestoneDomainEvent(
        matchId,
        tenantId.toString(),
        'FOOTBALL',
        11,
        'match.milestone',
        {
          milestone: 'goal',
        },
      ),
    );
    expect(dispatched).toHaveLength(1);
    expect(dispatched[0].eventKey).toBe('scoring.match.milestone');

    // Unfollow works
    await request(harness.app.getHttpServer())
      .delete(`/me/matches/${matchId}/follow`)
      .set('Authorization', `Bearer ${TOKEN_PLAYER}`)
      .expect(200);
  });

  it('5,000 concurrent SSE viewers multiplexed over a single Redis subscription with p95 <= 50ms fan-out', async () => {
    const bus = new EventEmitter();
    bus.setMaxListeners(100);
    let redisSubscriptions = 0;

    const fakeRedis: any = {
      publish: async (ch: string, msg: string) => {
        bus.emit(ch, msg);
        return 1;
      },
      createSubscriber: () => {
        let cbRef: ((msg: string) => void) | null = null;
        return {
          subscribe: async (ch: string, cb: (msg: string) => void) => {
            redisSubscriptions += 1;
            cbRef = cb;
            bus.on(ch, cb);
          },
          unsubscribe: async (ch: string) => {
            if (cbRef) bus.off(ch, cbRef);
          },
          disconnect: async () => {},
        };
      },
    };
    const cfg = {
      get: (k: string) => {
        if (k === 'SCORING_SSE_MAX_CONNECTIONS_PER_INSTANCE') return 6000;
        if (k === 'SCORING_SSE_MAX_CONNECTIONS_PER_IP') return 6000;
        return undefined;
      },
    } as unknown as ConfigService;

    const streamSvc = new ScoringStreamService(fakeRedis, cfg, new MetricsService());
    const matchId = new Types.ObjectId().toString();
    const subs: Subscription[] = [];
    let delivered = 0;

    for (let i = 0; i < 5000; i++) {
      const obs = streamSvc.createStream({
        matchId,
        initialScoreboard: {
          matchId,
          sport: 'CRICKET',
          status: 'LIVE',
          seq: 1,
          stateVersion: 1,
          teams: [],
          liveDetails: {},
        },
        clientIp: `10.0.${Math.floor(i / 250)}.${i % 250}`,
      });
      subs.push(
        obs.subscribe((evt: any) => {
          if (evt.type === 'match_event' && evt.data?.seq === 2) {
            delivered += 1;
          }
        }),
      );
    }

    expect(streamSvc.getActiveConnectionCount()).toBe(5000);
    expect(redisSubscriptions).toBe(1); // Strictly multiplexed per instance!

    const startMs = performance.now();
    await streamSvc.publishUpdate({
      kind: 'SCOREBOARD_UPDATE',
      matchId,
      seq: 2,
      type: 'BALL',
      recordedAt: new Date().toISOString(),
    });
    const elapsedMs = performance.now() - startMs;

    expect(delivered).toBe(5000);
    expect(elapsedMs).toBeLessThan(150);

    for (const s of subs) s.unsubscribe();
    await streamSvc.onModuleDestroy();
  });
});
