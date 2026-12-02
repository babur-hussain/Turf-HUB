import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import mongoose, { Connection, Types } from 'mongoose';
import { ConfigService } from '@nestjs/config';
import { z } from 'zod';
import {
  PackRegistry,
  SportPack,
  defaultPackRegistry,
  fail,
  ok,
  ScoringErrorCode,
} from '@turfhub/scoring-engine';
import { Match, MatchSchema } from '../../src/modules/scoring/schemas/match.schema';
import { MatchEvent, MatchEventSchema } from '../../src/modules/scoring/schemas/match-event.schema';
import {
  MatchEventVoid,
  MatchEventVoidSchema,
} from '../../src/modules/scoring/schemas/match-event-void.schema';
import {
  MatchSnapshot,
  MatchSnapshotSchema,
} from '../../src/modules/scoring/schemas/match-snapshot.schema';
import { MatchRepository } from '../../src/modules/scoring/repositories/match.repository';
import { MatchEventRepository } from '../../src/modules/scoring/repositories/match-event.repository';
import { EventStoreService } from '../../src/modules/scoring/services/event-store.service';
import { ScorerLeaseService } from '../../src/modules/scoring/services/scorer-lease.service';
import { runInTenantContext } from '../../src/common/tenant/tenant-context';
import { AppendOnlyViolationError } from '../../src/common/database/plugins/append-only.plugin';
import { TenantRole } from '@turfhub/shared';

const TEST_PACK_ID = 'GROUP1_TEST_SPORT';

function registerGroup1TestPack(registry: PackRegistry) {
  if (registry.has(TEST_PACK_ID)) return;
  const pack: SportPack<{ maxPoints: number }, { scores: Record<string, number> }> = {
    sportId: TEST_PACK_ID,
    packVersion: '1.0.0',
    family: 'test',
    labelKey: 'sports.test',
    variants: [],
    supportedTeamSizes: { min: 1, max: 5, recommended: [2] },
    configSchema: z.object({ maxPoints: z.number().int().min(1).default(100) }),
    eventSchemas: {
      POINT: z.object({ teamId: z.string(), points: z.number().int().min(1).max(10) }),
      REQUIRE_SCORE: z.object({ teamId: z.string(), minScore: z.number().int().min(1) }),
    },
    initState: setup => {
      const scores: Record<string, number> = {};
      for (const t of setup.teams) scores[t.teamId] = 0;
      return { scores };
    },
    validate: (core, evt) => {
      if (evt.type === 'REQUIRE_SCORE') {
        const p = evt.payload as { teamId: string; minScore: number };
        if ((core.sportState.scores[p.teamId] || 0) < p.minScore) {
          return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.errors.minScoreRequired');
        }
      }
      return ok;
    },
    reduce: (core, evt) => {
      const next = structuredClone(core.sportState);
      if (evt.type === 'POINT') {
        const p = evt.payload as { teamId: string; points: number };
        next.scores[p.teamId] = (next.scores[p.teamId] || 0) + p.points;
      }
      return { sportState: next };
    },
    calculateResult: core => ({
      status: 'WIN',
      winnerTeamId: Object.entries(core.sportState.scores).sort((a, b) => b[1] - a[1])[0]?.[0],
      summary: { key: 'scoring.result.win', params: {} },
    }),
    project: core => ({
      scoreboard: {
        matchId: core.setup.matchId,
        sport: core.setup.sport,
        status: core.status,
        seq: core.lastSeq,
        stateVersion: core.stateVersion,
        teams: core.setup.teams.map(t => ({
          ...t,
          score: core.sportState.scores[t.teamId] || 0,
          primaryText: String(core.sportState.scores[t.teamId] || 0),
        })),
        liveDetails: {},
        result: core.result,
      },
      scorecard: {
        matchId: core.setup.matchId,
        sport: core.setup.sport,
        status: core.status,
        teams: core.setup.teams,
        sections: [],
        result: core.result,
      },
      timeline: [],
      participantStats: {},
      summary: { key: 'scoring.status.live', params: {} },
      milestones: core.milestones,
    }),
  };
  registry.register(pack);
}

describe('Group 1: Event Store, Append-Only, Snapshots, Concurrency, Lease, UNDO & Corrections', () => {
  let replSet: MongoMemoryReplSet;
  let connection: Connection;
  let matchRepo: MatchRepository;
  let eventRepo: MatchEventRepository;
  let eventStore: EventStoreService;
  let leaseService: ScorerLeaseService;
  let eventModel: mongoose.Model<any>;

  const tenantId = new Types.ObjectId().toString();
  const scorerA = new Types.ObjectId().toString();
  const scorerB = new Types.ObjectId().toString();
  const managerUser = new Types.ObjectId().toString();

  beforeAll(async () => {
    registerGroup1TestPack(defaultPackRegistry);

    replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    const uri = replSet.getUri();
    const conn = await mongoose.createConnection(uri).asPromise();
    connection = conn;

    const matchModel = conn.model(Match.name, MatchSchema);
    eventModel = conn.model(MatchEvent.name, MatchEventSchema);
    const voidModel = conn.model(MatchEventVoid.name, MatchEventVoidSchema);
    const snapshotModel = conn.model(MatchSnapshot.name, MatchSnapshotSchema);

    await Promise.all([
      matchModel.syncIndexes(),
      eventModel.syncIndexes(),
      voidModel.syncIndexes(),
      snapshotModel.syncIndexes(),
    ]);

    matchRepo = new MatchRepository(matchModel as any);
    eventRepo = new MatchEventRepository(eventModel as any, voidModel as any, snapshotModel as any);

    const config = new ConfigService({
      SNAPSHOT_EVERY: '5',
      SCORER_LEASE_SECONDS: '2',
    });

    eventStore = new EventStoreService(connection, matchRepo, eventRepo, config);
    const mockAudit = { record: async () => ({}) } as any;
    leaseService = new ScorerLeaseService(matchRepo, config, mockAudit);
  }, 60000);

  afterAll(async () => {
    await connection?.close();
    await replSet?.stop();
  });

  async function createStartedMatch() {
    return runInTenantContext(
      { tenantId, userId: managerUser, role: TenantRole.OWNER },
      async () => {
        const match = await matchRepo.create({
          venueId: new Types.ObjectId(),
          groundId: new Types.ObjectId(),
          sport: TEST_PACK_ID,
          ruleset: { packId: TEST_PACK_ID, packVersion: '1.0.0', config: { maxPoints: 100 } },
          status: 'SCHEDULED',
          scheduledAt: new Date(),
          teams: [
            { teamId: 'A', name: 'Team A', shortName: 'A' },
            { teamId: 'B', name: 'Team B', shortName: 'B' },
          ],
          participants: [],
          createdBy: new Types.ObjectId(managerUser),
        } as any);

        await leaseService.claimOrRenew(match._id.toString(), scorerA);
        await eventStore.appendEvents(match._id.toString(), scorerA, [
          { eventId: 'evt-start', expectedSeq: 0, type: 'MATCH_STARTED', payload: {} },
        ]);
        return match._id.toString();
      },
    );
  }

  beforeEach(async () => {
    // Keep collections clean between tests via dropCollection/system cleanup on replset if needed
  });

  it('enforces append-only plugin on match_events (forbids updates & deletes)', async () => {
    const matchId = await createStartedMatch();

    await runInTenantContext({ tenantId, userId: scorerA, role: TenantRole.STAFF }, async () => {
      await expect(
        eventModel.updateOne(
          { tenantId: new Types.ObjectId(tenantId), matchId: new Types.ObjectId(matchId), seq: 1 },
          { $set: { type: 'TAMPERED' } },
        ),
      ).rejects.toThrow(AppendOnlyViolationError);

      await expect(
        eventModel.deleteOne({
          tenantId: new Types.ObjectId(tenantId),
          matchId: new Types.ObjectId(matchId),
          seq: 1,
        }),
      ).rejects.toThrow(AppendOnlyViolationError);

      await expect(
        eventModel.findOneAndUpdate(
          { tenantId: new Types.ObjectId(tenantId), matchId: new Types.ObjectId(matchId), seq: 1 },
          { $set: { seq: 99 } },
        ),
      ).rejects.toThrow(AppendOnlyViolationError);
    });
  });

  it('enforces idempotency, snapshot cadence, and UNDO/CORRECTION chain re-validation', async () => {
    const matchId = await createStartedMatch(); // seq 1

    await runInTenantContext({ tenantId, userId: scorerA, role: TenantRole.STAFF }, async () => {
      // Idempotent append + replay
      const res1 = await eventStore.appendEvents(matchId, scorerA, [
        { eventId: 'p-1', expectedSeq: 1, type: 'POINT', payload: { teamId: 'A', points: 2 } },
      ]);
      expect(res1.seq).toBe(2);
      expect(res1.idempotentReplay).toBe(false);

      const res1Retry = await eventStore.appendEvents(matchId, scorerA, [
        { eventId: 'p-1', expectedSeq: 1, type: 'POINT', payload: { teamId: 'A', points: 2 } },
      ]);
      expect(res1Retry.idempotentReplay).toBe(true);
      expect(res1Retry.seq).toBe(2);

      // Append 3 more events to hit SNAPSHOT_EVERY=5 boundary (seq 3, 4, 5)
      await eventStore.appendEvents(matchId, scorerA, [
        { eventId: 'p-2', expectedSeq: 2, type: 'POINT', payload: { teamId: 'A', points: 3 } }, // score A=5
        {
          eventId: 'p-3',
          expectedSeq: 3,
          type: 'REQUIRE_SCORE',
          payload: { teamId: 'A', minScore: 4 },
        },
        { eventId: 'p-4', expectedSeq: 4, type: 'POINT', payload: { teamId: 'B', points: 1 } },
      ]);

      const snap = await eventRepo.getLatestSnapshot(matchId);
      expect(snap).not.toBeNull();
      expect(snap!.seq).toBe(5);

      // Voiding seq 2 (which gave A 2 pts, leaving A=3 < 4 required by seq 4!) must be REJECTED
      await expect(
        eventStore.appendEvents(matchId, scorerA, [
          {
            eventId: 'undo-bad',
            expectedSeq: 5,
            type: 'UNDO',
            payload: { targetSeq: 2, reason: 'Bad void' },
          },
        ]),
      ).rejects.toMatchObject({
        response: expect.objectContaining({
          code: 'UNDO_CONFLICT',
        }),
      });

      // Valid CORRECTION: void seq 2 (+2) and replace with +5 so seq 4 (minScore=4) still passes!
      const corrected = await eventStore.appendEvents(matchId, scorerA, [
        {
          eventId: 'corr-1',
          expectedSeq: 5,
          type: 'CORRECTION',
          payload: { voidSeqs: [2], reason: 'Scorer fixed points' },
        },
        {
          eventId: 'corr-rep-1',
          type: 'POINT',
          replacesSeq: 2,
          payload: { teamId: 'A', points: 5 },
        },
      ]);
      expect(corrected.seq).toBe(7);
      // Team A total = 5 (replacement at seq 2) + 3 (seq 3) = 8
      expect(corrected.scoreboard.teams.find(t => t.teamId === 'A')?.score).toBe(8);
    });
  });

  it('handles 50 concurrent appends cleanly via STALE_SEQ / unique seq guard with no gaps or duplicates', async () => {
    const matchId = await createStartedMatch(); // seq 1

    await runInTenantContext({ tenantId, userId: scorerA, role: TenantRole.STAFF }, async () => {
      // Launch 20 parallel contenders all expecting seq 1 -> strictly 1 succeeds, others get 409 STALE_SEQ
      const attempts = Array.from({ length: 20 }, (_, i) =>
        eventStore
          .appendEvents(matchId, scorerA, [
            {
              eventId: `race-${i}`,
              expectedSeq: 1,
              type: 'POINT',
              payload: { teamId: 'A', points: 1 },
            },
          ])
          .then(r => ({ ok: true as const, seq: r.seq }))
          .catch(err => ({
            ok: false as const,
            status: err.getStatus?.(),
            code: err.getResponse?.()?.code,
          })),
      );
      const results = await Promise.all(attempts);
      const successes = results.filter(r => r.ok);
      const conflicts = results.filter(r => !r.ok);
      expect(successes).toHaveLength(1);
      expect(successes[0]!.seq).toBe(2);
      expect(conflicts).toHaveLength(19);
      conflicts.forEach(c => {
        if (!c.ok) {
          expect(c.status).toBe(409);
          expect(c.code).toBe('STALE_SEQ');
        }
      });

      // Now run 48 parallel appends with retry-on-409 to accumulate seq 3..50 cleanly
      const workers = Array.from({ length: 48 }, (_, idx) => async () => {
        const eventId = `par-retry-${idx}`;
        let expectedSeq = 2;
        for (let attempt = 0; attempt < 60; attempt++) {
          try {
            await leaseService.claimOrRenew(matchId, scorerA);
            const res = await eventStore.appendEvents(matchId, scorerA, [
              { eventId, expectedSeq, type: 'POINT', payload: { teamId: 'B', points: 1 } },
            ]);
            return res.seq;
          } catch (err: any) {
            if (err?.getStatus?.() === 409) {
              expectedSeq = err.getResponse().currentSeq;
              continue;
            }
            throw err;
          }
        }
        throw new Error('Exceeded retry budget');
      });

      const assignedSeqs = await Promise.all(workers.map(w => w()));
      const sorted = [...assignedSeqs].sort((a, b) => a - b);
      expect(sorted).toEqual(Array.from({ length: 48 }, (_, i) => i + 3));

      const stored = await eventRepo.findByMatch(matchId, 0);
      expect(stored.map(e => e.seq)).toEqual(Array.from({ length: 50 }, (_, i) => i + 1));
    });
  }, 30000);

  it('enforces scorer lease exclusivity, auto-expiry, and manager takeover', async () => {
    const matchId = await createStartedMatch(); // scorerA holds lease (TTL=2s)

    await runInTenantContext({ tenantId, userId: scorerB, role: TenantRole.STAFF }, async () => {
      // Scorer B cannot claim while scorer A lease is active
      await expect(leaseService.claimOrRenew(matchId, scorerB)).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'SCORER_LEASE_HELD' }),
      });

      // Scorer B cannot append events without lease
      await expect(
        eventStore.appendEvents(matchId, scorerB, [
          {
            eventId: 'unauth-1',
            expectedSeq: 1,
            type: 'POINT',
            payload: { teamId: 'A', points: 1 },
          },
        ]),
      ).rejects.toMatchObject({
        response: expect.objectContaining({ code: 'SCORER_LEASE_REQUIRED' }),
      });
    });

    // Manager can take over immediately
    await runInTenantContext(
      { tenantId, userId: managerUser, role: TenantRole.OWNER },
      async () => {
        const takeoverRes = await leaseService.takeover(
          matchId,
          managerUser,
          'Scorer battery died',
        );
        expect(takeoverRes.previousHolderUserId).toBe(scorerA);
        expect(takeoverRes.lease.holderUserId).toBe(managerUser);
      },
    );

    // Wait >2s for lease expiry -> scorer B can claim cleanly
    await new Promise(r => setTimeout(r, 2200));
    await runInTenantContext({ tenantId, userId: scorerB, role: TenantRole.STAFF }, async () => {
      const claimed = await leaseService.claimOrRenew(matchId, scorerB);
      expect(claimed.holderUserId).toBe(scorerB);
    });
  });
});
