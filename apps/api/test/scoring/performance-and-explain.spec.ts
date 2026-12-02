import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { performance } from 'perf_hooks';
import { Types } from 'mongoose';
import * as crypto from 'crypto';
import {
  cricketPack,
  CricketConfigSchema,
  EventEnvelope,
  footballPack,
  GoalSportConfigSchema,
  MatchSetup,
  replayEvents,
} from '@turfhub/scoring-engine';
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
import { MatchVisibility } from '../../src/modules/scoring/schemas/match.schema';

function extractPlanStages(plan: any): string[] {
  if (!plan || typeof plan !== 'object') return [];
  const stages: string[] = [];
  if (typeof plan.stage === 'string') stages.push(plan.stage);
  if (plan.inputStage) stages.push(...extractPlanStages(plan.inputStage));
  if (Array.isArray(plan.inputStages)) {
    for (const s of plan.inputStages) stages.push(...extractPlanStages(s));
  }
  return stages;
}

describe('Group 7B: Replay Performance (<50ms), HTTP Append Latency & MongoDB Explain Index Verification', () => {
  let harness: LocalScoringHarness;
  let tenantId: Types.ObjectId;
  let venueId: Types.ObjectId;
  let groundId: Types.ObjectId;
  let ownerId: Types.ObjectId;

  const TOKEN_OWNER = 'uid-perf-owner';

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
    groundId = new Types.ObjectId();
    ownerId = new Types.ObjectId();

    await harness.models.tenant.create({
      _id: tenantId,
      businessName: 'Perf Turf',
      slug: 'perf-turf',
      ownerUserId: ownerId,
      contactPhone: '+919700000001',
      contactEmail: 'perf@turfhub.local',
      address: { city: 'Bengaluru', state: 'KA' },
      agreement: { version: '1.0', acceptedAt: new Date(), acceptedByUserId: ownerId },
      status: TenantStatus.ACTIVE,
      kyc: { status: KycStatus.VERIFIED },
      features: { scoring: true },
    });

    await harness.models.user.create({
      _id: ownerId,
      firebaseUid: TOKEN_OWNER,
      name: 'Perf Owner',
      phone: '+919700000001',
      roles: [UserRole.OWNER],
      memberships: [{ tenantId, role: TenantRole.OWNER }],
      status: UserStatus.ACTIVE,
    });

    await harness.models.venue.create({
      _id: venueId,
      tenantId,
      name: 'Perf Arena',
      slug: 'perf-arena',
      address: { line1: '100 Feet Rd', city: 'Bengaluru', state: 'KA', pincode: '560038' },
      location: { type: 'Point', coordinates: [77.64, 12.97] },
      contact: '+919700000001',
      sports: ['BADMINTON'],
      status: VenueStatus.LIVE,
    });

    await harness.models.ground.create({
      _id: groundId,
      tenantId,
      venueId,
      name: 'Court Perf',
      sport: 'BADMINTON',
      sizeLabel: 'Badminton Court',
      surface: 'Synthetic',
      status: GroundStatus.ACTIVE,
    });
  });

  it('1. 600-ball Cricket ODI replay without snapshot completes in <50ms', () => {
    const cfg = CricketConfigSchema.parse({
      oversPerInnings: 50,
      playersPerSide: 11,
      ballsPerOver: 6,
      maxOversPerBowler: 10,
    });
    const setup: MatchSetup<any> = {
      matchId: 'perf-odi-cricket',
      sport: 'CRICKET',
      variant: 'standard',
      ruleset: { packId: 'CRICKET', packVersion: '1.0.0', config: cfg },
      teams: [
        { teamId: 'T1', name: 'Team One', shortName: 'T1' },
        { teamId: 'T2', name: 'Team Two', shortName: 'T2' },
      ],
      participants: [
        ...Array.from({ length: 11 }, (_, i) => ({
          participantId: `a${i + 1}`,
          displayName: `Batter A${i + 1}`,
          teamId: 'T1',
        })),
        ...Array.from({ length: 11 }, (_, i) => ({
          participantId: `b${i + 1}`,
          displayName: `Player B${i + 1}`,
          teamId: 'T2',
        })),
      ],
      scheduledAt: '2026-12-01T09:00:00.000Z',
    };

    const events: EventEnvelope[] = [];
    let seq = 1;
    const mk = (type: string, payload: Record<string, unknown>): EventEnvelope => ({
      seq,
      eventId: `odi-${seq++}`,
      type,
      payload,
      recordedAt: new Date(Date.parse('2026-12-01T09:00:00.000Z') + seq * 5000).toISOString(),
    });

    events.push(mk('MATCH_STARTED', {}));
    // Two full 50-over innings = 600 legal balls
    for (let innings = 0; innings < 2; innings++) {
      const battingTeamId = innings === 0 ? 'T1' : 'T2';
      const bowlingTeamId = innings === 0 ? 'T2' : 'T1';
      const batPrefix = innings === 0 ? 'a' : 'b';
      const bowlPrefix = innings === 0 ? 'b' : 'a';

      events.push(
        mk('INNINGS_STARTED', {
          battingTeamId,
          bowlingTeamId,
          strikerId: `${batPrefix}1`,
          nonStrikerId: `${batPrefix}2`,
          bowlerId: `${bowlPrefix}1`,
        }),
      );

      for (let over = 0; over < 50; over++) {
        if (over > 0) {
          events.push(
            mk('BOWLER_SELECTED', {
              bowlerId: `${bowlPrefix}${(over % 5) + 1}`,
            }),
          );
        }
        for (let ball = 0; ball < 6; ball++) {
          const runs = innings === 0 ? (ball % 2 === 0 ? 1 : 0) : 0;
          events.push(mk('BALL', { runsOffBat: runs }));
        }
      }
    }

    // Warmup JIT
    replayEvents(setup, events, cricketPack);

    const start = performance.now();
    const state = replayEvents(setup, events, cricketPack);
    const durationMs = performance.now() - start;

    expect(state.status).toBe('COMPLETED');
    expect(durationMs).toBeLessThan(50);
  });

  it('2. 3-hour Football event log replay completes in <50ms', () => {
    const cfg = GoalSportConfigSchema.parse({
      periods: 2,
      periodDurationMinutes: 45,
      clockMode: 'RUNNING',
      extraTimeEnabled: true,
      extraTimePeriods: 2,
      extraTimeDurationMinutes: 15,
      penaltyShootoutEnabled: true,
    });
    const setup: MatchSetup<any> = {
      matchId: 'perf-football-3h',
      sport: 'FOOTBALL',
      variant: '11-a-side',
      ruleset: { packId: 'FOOTBALL', packVersion: '1.0.0', config: cfg },
      teams: [
        { teamId: 'HOME', name: 'Home FC', shortName: 'HOM' },
        { teamId: 'AWAY', name: 'Away FC', shortName: 'AWY' },
      ],
      participants: [
        ...Array.from({ length: 14 }, (_, i) => ({
          participantId: `h${i + 1}`,
          displayName: `Home ${i + 1}`,
          teamId: 'HOME',
          role: i >= 11 ? 'SUB' : 'STARTER',
        })),
        ...Array.from({ length: 14 }, (_, i) => ({
          participantId: `a${i + 1}`,
          displayName: `Away ${i + 1}`,
          teamId: 'AWAY',
          role: i >= 11 ? 'SUB' : 'STARTER',
        })),
      ],
      scheduledAt: '2026-12-01T15:00:00.000Z',
    };

    const events: EventEnvelope[] = [];
    let seq = 1;
    const mk = (
      type: string,
      payload: Record<string, unknown>,
      minOffset: number,
    ): EventEnvelope => ({
      seq,
      eventId: `fb-${seq++}`,
      type,
      payload,
      recordedAt: new Date(
        Date.parse('2026-12-01T15:00:00.000Z') + minOffset * 60_000,
      ).toISOString(),
    });

    events.push(mk('MATCH_STARTED', {}, 0));
    events.push(mk('PERIOD_STARTED', { periodNumber: 1, periodType: 'REGULAR' }, 0));
    for (let m = 2; m <= 44; m += 3) {
      events.push(mk('FOUL', { teamId: m % 2 === 0 ? 'HOME' : 'AWAY' }, m));
    }
    events.push(mk('GOAL', { teamId: 'HOME', scorerId: 'h1', goalType: 'regular' }, 22));
    events.push(mk('CARD', { participantId: 'a2', cardType: 'YELLOW' }, 30));
    events.push(mk('STOPPAGE_ADDED', { minutes: 3 }, 44));
    events.push(mk('PERIOD_ENDED', {}, 48));

    events.push(mk('PERIOD_STARTED', { periodNumber: 2, periodType: 'REGULAR' }, 63));
    events.push(
      mk('SUBSTITUTION', { teamId: 'HOME', outParticipantId: 'h10', inParticipantId: 'h12' }, 75),
    );
    events.push(mk('GOAL', { teamId: 'AWAY', scorerId: 'a1', goalType: 'regular' }, 88));
    events.push(mk('PERIOD_ENDED', {}, 110));

    events.push(mk('PERIOD_STARTED', { periodNumber: 3, periodType: 'EXTRA_TIME' }, 120));
    events.push(mk('PERIOD_ENDED', {}, 136));
    events.push(mk('PERIOD_STARTED', { periodNumber: 4, periodType: 'EXTRA_TIME' }, 140));
    events.push(mk('PERIOD_ENDED', {}, 156));
    events.push(mk('PENALTY_SHOOTOUT_STARTED', { firstKickerTeamId: 'HOME' }, 160));
    events.push(mk('PENALTY_SHOOTOUT_KICK', { teamId: 'HOME', kickerId: 'h1', scored: true }, 162));
    events.push(
      mk('PENALTY_SHOOTOUT_KICK', { teamId: 'AWAY', kickerId: 'a1', scored: false }, 163),
    );
    events.push(mk('PENALTY_SHOOTOUT_KICK', { teamId: 'HOME', kickerId: 'h2', scored: true }, 164));
    events.push(
      mk('PENALTY_SHOOTOUT_KICK', { teamId: 'AWAY', kickerId: 'a2', scored: false }, 165),
    );
    events.push(mk('PENALTY_SHOOTOUT_KICK', { teamId: 'HOME', kickerId: 'h3', scored: true }, 166));
    events.push(
      mk('PENALTY_SHOOTOUT_KICK', { teamId: 'AWAY', kickerId: 'a3', scored: false }, 167),
    );

    replayEvents(setup, events, footballPack, { asOf: '2026-12-01T18:00:00.000Z' });
    const start = performance.now();
    const state = replayEvents(setup, events, footballPack, { asOf: '2026-12-01T18:00:00.000Z' });
    const durationMs = performance.now() - start;

    expect(state.status).toBe('COMPLETED');
    expect(durationMs).toBeLessThan(50);
  });

  it('3. Measures HTTP single-event append latency & asserts IXSCAN (zero COLLSCAN) via Mongo explain()', async () => {
    const server = harness.app.getHttpServer();
    const createRes = await request(server)
      .post('/owner/matches')
      .set('Authorization', `Bearer ${TOKEN_OWNER}`)
      .send({
        venueId: venueId.toString(),
        groundId: groundId.toString(),
        sport: 'BADMINTON',
        visibility: MatchVisibility.PUBLIC,
        scheduledAt: new Date().toISOString(),
        teams: [
          { teamId: 't1', name: 'Fast A', shortName: 'FA' },
          { teamId: 't2', name: 'Fast B', shortName: 'FB' },
        ],
        participants: [
          { participantId: 'p1', displayName: 'One', teamId: 't1' },
          { participantId: 'p2', displayName: 'Two', teamId: 't2' },
        ],
      })
      .expect(201);

    const matchId = createRes.body.match._id;
    await request(server)
      .post(`/owner/matches/${matchId}/scorer/claim`)
      .set('Authorization', `Bearer ${TOKEN_OWNER}`)
      .expect(200);
    await request(server)
      .post(`/owner/matches/${matchId}/start`)
      .set('Authorization', `Bearer ${TOKEN_OWNER}`)
      .send({})
      .expect(200);

    // Measure 25 sequential single-event HTTP appends
    const latenciesMs: number[] = [];
    for (let i = 0; i < 25; i++) {
      const t0 = performance.now();
      await request(server)
        .post(`/owner/matches/${matchId}/events`)
        .set('Authorization', `Bearer ${TOKEN_OWNER}`)
        .send({
          eventId: crypto.randomUUID(),
          type: 'POINT',
          payload: { winnerTeamId: i % 2 === 0 ? 't1' : 't2' },
        })
        .expect(200);
      latenciesMs.push(performance.now() - t0);
    }

    const sorted = [...latenciesMs].sort((a, b) => a - b);
    const p95 = sorted[Math.floor(sorted.length * 0.95)]!;
    expect(p95).toBeLessThan(150);

    // Ensure indexes are built and run MongoDB explain('executionStats') on key queries
    await harness.models.match.syncIndexes();
    await harness.models.matchEvent.syncIndexes();

    const mExplain1 = await harness.models.match.collection
      .find({ tenantId, venueId, status: 'LIVE' })
      .sort({ scheduledAt: -1 })
      .explain('executionStats');
    const stages1 = extractPlanStages(mExplain1.queryPlanner?.winningPlan);
    expect(stages1).toContain('IXSCAN');
    expect(stages1).not.toContain('COLLSCAN');

    const mExplain2 = await harness.models.match.collection
      .find({ 'participants.userId': ownerId })
      .explain('executionStats');
    const stages2 = extractPlanStages(mExplain2.queryPlanner?.winningPlan);
    expect(stages2).toContain('IXSCAN');
    expect(stages2).not.toContain('COLLSCAN');

    const eExplain1 = await harness.models.matchEvent.collection
      .find({ matchId: new Types.ObjectId(matchId), seq: { $gt: 0 } })
      .sort({ seq: 1 })
      .explain('executionStats');
    const eStages1 = extractPlanStages(eExplain1.queryPlanner?.winningPlan);
    expect(eStages1).toContain('IXSCAN');
    expect(eStages1).not.toContain('COLLSCAN');
  });
});
