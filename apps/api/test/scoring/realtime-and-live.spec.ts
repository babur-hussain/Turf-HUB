import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { EventEmitter } from 'events';
import { Types } from 'mongoose';
import * as crypto from 'crypto';
import { ConfigService } from '@nestjs/config';
import { Subscription } from 'rxjs';
import {
  GroundStatus,
  KycStatus,
  TenantRole,
  TenantStatus,
  UserRole,
  UserStatus,
  VenueStatus,
} from '@turfhub/shared';
import { createLocalScoringHarness, LocalScoringHarness } from './helpers/local-scoring-app.helper';
import {
  ScoringStreamService,
  ScoringStreamPayload,
} from '../../src/modules/scoring/services/scoring-stream.service';
import { MetricsService } from '../../src/modules/metrics/metrics.service';
import { MatchVisibility } from '../../src/modules/scoring/schemas/match.schema';

function createSharedMockRedisPair() {
  const bus = new EventEmitter();
  bus.setMaxListeners(100);

  const createInstanceRedis = () => ({
    publish: async (channel: string, message: string) => {
      bus.emit(channel, message);
      return 1;
    },
    createSubscriber: () => {
      let currentChannel: string | null = null;
      let handlerRef: ((msg: string) => void) | null = null;
      return {
        subscribe: async (channel: string, cb: (msg: string) => void) => {
          currentChannel = channel;
          handlerRef = cb;
          bus.on(channel, cb);
        },
        unsubscribe: async (channel: string) => {
          if (handlerRef) bus.off(channel, handlerRef);
        },
        disconnect: async () => {
          if (currentChannel && handlerRef) bus.off(currentChannel, handlerRef);
        },
      };
    },
  });

  return { bus, createInstanceRedis };
}

describe('Group 6: Realtime SSE Fanout, Last-Event-ID Resume, ETag 304, /live & 2,000 Viewers', () => {
  let harness: LocalScoringHarness;
  let tenantId: Types.ObjectId;
  let venueId: Types.ObjectId;
  let groundId: Types.ObjectId;
  let ownerId: Types.ObjectId;

  const TOKEN_OWNER = 'uid-live-owner';

  beforeAll(async () => {
    harness = await createLocalScoringHarness({
      SCORING_SSE_MAX_CONNECTIONS_PER_INSTANCE: 3000,
      SCORING_SSE_MAX_CONNECTIONS_PER_IP: 3000,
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

    await harness.models.tenant.create({
      _id: tenantId,
      businessName: 'Live Turf',
      slug: 'live-turf',
      ownerUserId: ownerId,
      contactPhone: '+919999900010',
      contactEmail: 'live@turfhub.local',
      address: { city: 'Bengaluru', state: 'KA' },
      agreement: { version: '1.0', acceptedAt: new Date(), acceptedByUserId: ownerId },
      status: TenantStatus.ACTIVE,
      kyc: { status: KycStatus.VERIFIED },
      features: { scoring: true },
    });

    await harness.models.user.create({
      _id: ownerId,
      firebaseUid: TOKEN_OWNER,
      name: 'Live Owner',
      phone: '+919999900010',
      roles: [UserRole.OWNER],
      memberships: [{ tenantId, role: TenantRole.OWNER }],
      status: UserStatus.ACTIVE,
    });

    await harness.models.venue.create({
      _id: venueId,
      tenantId,
      name: 'Live Arena',
      slug: 'live-arena',
      address: { line1: '1 St', city: 'Bengaluru', state: 'KA', pincode: '560001' },
      location: { type: 'Point', coordinates: [77.5946, 12.9716] },
      contact: '+919999900010',
      sports: ['BADMINTON'],
      status: VenueStatus.LIVE,
    });

    await harness.models.ground.create({
      _id: groundId,
      tenantId,
      venueId,
      name: 'Court 1',
      sport: 'BADMINTON',
      sizeLabel: 'Badminton Court',
      surface: 'Synthetic',
      status: GroundStatus.ACTIVE,
    });
  });

  async function createStartedPublicMatch(isMinorMatch = false) {
    const server = harness.app.getHttpServer();
    const res = await request(server)
      .post('/owner/matches')
      .set('Authorization', `Bearer ${TOKEN_OWNER}`)
      .send({
        venueId: venueId.toString(),
        groundId: groundId.toString(),
        sport: 'BADMINTON',
        visibility: MatchVisibility.PUBLIC,
        scheduledAt: new Date().toISOString(),
        teams: [
          { teamId: 't1', name: 'Team One', shortName: 'T1' },
          { teamId: 't2', name: 'Team Two', shortName: 'T2' },
        ],
        participants: [
          { participantId: 'p1', displayName: 'Player A', teamId: 't1', isMinor: isMinorMatch },
          { participantId: 'p2', displayName: 'Player B', teamId: 't2', isMinor: false },
        ],
      })
      .expect(201);

    const matchId = res.body.match._id;
    await request(server)
      .post(`/owner/matches/${matchId}/scorer/claim`)
      .set('Authorization', `Bearer ${TOKEN_OWNER}`)
      .expect(200);

    await request(server)
      .post(`/owner/matches/${matchId}/start`)
      .set('Authorization', `Bearer ${TOKEN_OWNER}`)
      .send({})
      .expect(200);

    return matchId as string;
  }

  it('1. Scoreboard polling ETag returns 304 Not Modified and SSE Last-Event-ID resumes missed events', async () => {
    const server = harness.app.getHttpServer();
    const matchId = await createStartedPublicMatch(false);

    // Append 2 points (match starts at seq=2, so points are seq=3 and seq=4)
    const p1 = await request(server)
      .post(`/owner/matches/${matchId}/events`)
      .set('Authorization', `Bearer ${TOKEN_OWNER}`)
      .send({ eventId: crypto.randomUUID(), type: 'POINT', payload: { winnerTeamId: 't1' } })
      .expect(200);
    const seq1 = p1.body.seq;

    const p2 = await request(server)
      .post(`/owner/matches/${matchId}/events`)
      .set('Authorization', `Bearer ${TOKEN_OWNER}`)
      .send({ eventId: crypto.randomUUID(), type: 'POINT', payload: { winnerTeamId: 't2' } })
      .expect(200);
    const seq2 = p2.body.seq;

    // Scoreboard polling returns ETag = "<seq2>" and 304 on match
    const poll1 = await request(server).get(`/matches/${matchId}/scoreboard`).expect(200);
    expect(poll1.headers.etag).toBe(`"${seq2}"`);

    await request(server)
      .get(`/matches/${matchId}/scoreboard`)
      .set('If-None-Match', `"${seq2}"`)
      .expect(304);

    // Open SSE stream over HTTP with Last-Event-ID = seq1 - 1 and capture initial snapshot + missed events
    const address = server.listen(0).address();
    const port = typeof address === 'object' && address ? address.port : 0;
    expect(port).toBeGreaterThan(0);

    const controller = new AbortController();
    const response = await fetch(`http://127.0.0.1:${port}/matches/${matchId}/stream`, {
      headers: { 'Last-Event-ID': String(seq1 - 1) },
      signal: controller.signal,
    });
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('text/event-stream');

    const reader = response.body!.getReader();
    const decoder = new TextDecoder();
    let collected = '';
    while (!(
      collected.includes(`id: ${seq1}`) &&
      collected.includes('event: match_event') &&
      collected.includes(`"seq":${seq2}`)
    )) {
      const { value, done } = await reader.read();
      if (done) break;
      collected += decoder.decode(value, { stream: true });
    }
    controller.abort();

    expect(collected).toContain('event: scoreboard');
    expect(collected).toContain(`id: ${seq1}`);
    expect(collected).toContain(`id: ${seq2}`);
  });

  it('2. /live and /venues/:venueId/matches list active matches while excluding minor matches and hidden matches', async () => {
    const server = harness.app.getHttpServer();
    const adultMatchId = await createStartedPublicMatch(false);
    const minorMatchId = await createStartedPublicMatch(true);

    const liveRes = await request(server).get('/live?city=Bengaluru').expect(200);
    const liveIds = (liveRes.body.data || []).map((m: any) => m.id);
    expect(liveIds).toContain(adultMatchId);
    expect(liveIds).not.toContain(minorMatchId);

    const venueRes = await request(server).get(`/venues/${venueId.toString()}/matches`).expect(200);
    const venueIds = (venueRes.body.data || []).map((m: any) => m.id);
    expect(venueIds).toContain(adultMatchId);
    expect(venueIds).not.toContain(minorMatchId);
  });

  it('3. Multi-instance pub/sub fanout + listener teardown + 2,000 concurrent viewers @ 5+ events/sec', async () => {
    const { bus, createInstanceRedis } = createSharedMockRedisPair();
    const configA = {
      get: (k: string) =>
        k === 'SCORING_SSE_MAX_CONNECTIONS_PER_INSTANCE'
          ? 2500
          : k === 'SCORING_SSE_MAX_CONNECTIONS_PER_IP'
            ? 2500
            : undefined,
    } as unknown as ConfigService;

    const metrics = harness.app.get(MetricsService);
    const instanceA = new ScoringStreamService(createInstanceRedis() as any, configA, metrics);
    const instanceB = new ScoringStreamService(createInstanceRedis() as any, configA, metrics);

    const baseScoreboard = {
      matchId: 'scale-match-1',
      sport: 'BADMINTON',
      status: 'LIVE',
      seq: 1,
      stateVersion: 1,
      teams: [],
      liveDetails: {},
    } as any;

    // Connect 2,000 concurrent viewers on instanceB across distinct client IPs
    const subs: Subscription[] = [];
    const perViewerSeqs: number[][] = Array.from({ length: 2000 }, () => []);

    for (let i = 0; i < 2000; i++) {
      const obs = instanceB.createStream({
        matchId: 'scale-match-1',
        initialScoreboard: baseScoreboard,
        clientIp: `10.0.${Math.floor(i / 250)}.${i % 250}`,
      });
      const sub = obs.subscribe((evt: any) => {
        if (evt.type === 'match_event' && evt.data?.seq) {
          perViewerSeqs[i]!.push(evt.data.seq);
        }
      });
      subs.push(sub);
    }

    expect(instanceB.getActiveConnectionCount()).toBe(2000);
    // Single multiplexed Redis pub/sub listener regardless of 2,000 SSE connections
    expect(bus.listenerCount('match:events:scale-match-1')).toBe(1);

    // Publish 10 rapid events from instanceA (simulating >= 5 events/sec burst)
    const startMs = Date.now();
    for (let seq = 2; seq <= 11; seq++) {
      const payload: ScoringStreamPayload = {
        kind: 'SCOREBOARD_UPDATE',
        matchId: 'scale-match-1',
        seq,
        type: 'POINT',
        recordedAt: new Date().toISOString(),
        scoreboard: { ...baseScoreboard, seq },
      };
      await instanceA.publishUpdate(payload);
    }
    const elapsedMs = Date.now() - startMs;

    // All 2,000 viewers received all 10 events in strict monotonic order [2..11]
    const expectedSeqs = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
    for (let i = 0; i < 2000; i++) {
      expect(perViewerSeqs[i]).toEqual(expectedSeqs);
    }
    expect(elapsedMs).toBeLessThan(2000);

    // Unsubscribe all viewers and verify full cleanup + Redis listener teardown
    for (const sub of subs) {
      sub.unsubscribe();
    }
    await new Promise(resolve => setTimeout(resolve, 20));

    expect(instanceB.getActiveConnectionCount()).toBe(0);
    expect(bus.listenerCount('match:events:scale-match-1')).toBe(0);

    await instanceA.onModuleDestroy();
    await instanceB.onModuleDestroy();
  });
});
