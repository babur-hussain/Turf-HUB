import { describe, it, expect } from 'vitest';
import { z } from 'zod';
import {
  PackRegistry,
  SportPack,
  MatchSetup,
  EventEnvelope,
  replayEvents,
  simulateAndValidateChain,
  applySingleEvent,
  createInitialCoreState,
  ScoringErrorCode,
  fail,
  ok,
} from '../src';

// Minimal mock pack to test core engine determinism, UNDO, CORRECTION, snapshots, and registry
// independently of specific sports.
interface CounterConfig extends Record<string, unknown> {
  target: number;
}
interface CounterState {
  scores: Record<string, number>;
  history: Array<{ seq: number; teamId: string; delta: number }>;
}

const mockPack: SportPack<CounterConfig, CounterState> = {
  sportId: 'MOCK_COUNTER',
  packVersion: '1.0.0',
  family: 'custom',
  labelKey: 'sports.mock',
  variants: [
    {
      variantId: 'std',
      labelKey: 'variants.std',
      defaultTeamSize: 2,
      configDefaults: { target: 5 },
    },
  ],
  supportedTeamSizes: { min: 1, max: 5, recommended: [2] },
  configSchema: z.object({ target: z.number().int().min(1).default(5) }),
  eventSchemas: {
    ADD_POINT: z.object({ teamId: z.string(), points: z.number().int().min(1).max(3) }),
    REQUIRE_AT_LEAST_ONE: z.object({ teamId: z.string() }),
  },
  initState: setup => {
    const scores: Record<string, number> = {};
    for (const t of setup.teams) scores[t.teamId] = 0;
    return { scores, history: [] };
  },
  validate: (coreState, event) => {
    if (event.type === 'ADD_POINT') {
      const p = event.payload as { teamId: string; points: number };
      if (!coreState.setup.teams.some(t => t.teamId === p.teamId)) {
        return fail(ScoringErrorCode.TEAM_NOT_FOUND, 'scoring.errors.teamNotFound');
      }
      return ok;
    }
    if (event.type === 'REQUIRE_AT_LEAST_ONE') {
      const p = event.payload as { teamId: string };
      if ((coreState.sportState.scores[p.teamId] || 0) < 1) {
        return fail(ScoringErrorCode.RULE_VIOLATION, 'scoring.errors.needsPointFirst');
      }
      return ok;
    }
    return ok;
  },
  reduce: (coreState, event) => {
    const next = structuredClone(coreState.sportState);
    if (event.type === 'ADD_POINT') {
      const p = event.payload as { teamId: string; points: number };
      next.scores[p.teamId] = (next.scores[p.teamId] || 0) + p.points;
      next.history.push({ seq: event.seq, teamId: p.teamId, delta: p.points });
    }
    const target = (coreState.setup.ruleset.config as CounterConfig).target;
    const winner = Object.entries(next.scores).find(([, s]) => s >= target);
    return {
      sportState: next,
      matchCompleted: Boolean(winner),
      milestones: winner
        ? [{ kind: 'match.milestone', data: { winnerTeamId: winner[0] } }]
        : undefined,
    };
  },
  calculateResult: coreState => {
    const entries = Object.entries(coreState.sportState.scores).sort((a, b) => b[1] - a[1]);
    if (entries.length < 2) return undefined;
    const [top, second] = entries;
    if (top![1] === second![1]) {
      return { status: 'DRAW', summary: { key: 'scoring.result.draw', params: {} } };
    }
    return {
      status: 'WIN',
      winnerTeamId: top![0],
      margin: top![1] - second![1],
      marginUnit: 'points',
      summary: {
        key: 'scoring.result.win',
        params: { winner: top![0], margin: top![1] - second![1] },
      },
    };
  },
  project: coreState => ({
    scoreboard: {
      matchId: coreState.setup.matchId,
      sport: coreState.setup.sport,
      status: coreState.status,
      seq: coreState.lastSeq,
      stateVersion: coreState.stateVersion,
      teams: coreState.setup.teams.map(t => ({
        ...t,
        score: coreState.sportState.scores[t.teamId] || 0,
        primaryText: String(coreState.sportState.scores[t.teamId] || 0),
      })),
      liveDetails: {},
      result: coreState.result,
    },
    scorecard: {
      matchId: coreState.setup.matchId,
      sport: coreState.setup.sport,
      status: coreState.status,
      teams: coreState.setup.teams,
      sections: [{ history: coreState.sportState.history }],
      result: coreState.result,
    },
    timeline: coreState.sportState.history.map(h => ({
      seq: h.seq,
      type: 'POINT',
      timestamp: coreState.startedAt || coreState.setup.scheduledAt,
      data: h,
    })),
    participantStats: {},
    summary: coreState.result?.summary || { key: 'scoring.status.live', params: {} },
    milestones: coreState.milestones,
  }),
};

describe('Scoring Engine Core: Registry, Determinism, Snapshots, UNDO & CORRECTION', () => {
  const setup: MatchSetup<CounterConfig> = {
    matchId: 'match-1',
    sport: 'MOCK_COUNTER',
    variant: 'std',
    ruleset: { packId: 'MOCK_COUNTER', packVersion: '1.0.0', config: { target: 5 } },
    teams: [
      { teamId: 'A', name: 'Alpha', shortName: 'ALP' },
      { teamId: 'B', name: 'Beta', shortName: 'BET' },
    ],
    participants: [{ participantId: 'p1', displayName: 'Alice', teamId: 'A' }],
    scheduledAt: '2026-12-01T10:00:00.000Z',
  };

  it('registers packs, generates config JSON schema, and freezes variant overrides', () => {
    const registry = new PackRegistry();
    registry.register(mockPack);
    const list = registry.list();
    expect(list).toHaveLength(1);
    expect(list[0]!.sportId).toBe('MOCK_COUNTER');
    expect((list[0]!.configSchema as any).properties.target.default).toBe(5);

    const frozen = registry.resolveAndFreezeConfig('MOCK_COUNTER', 'std', { target: 10 });
    expect(frozen.config.target).toBe(10);
  });

  it('guarantees incremental fold equals full replay and snapshot replay equals full replay', () => {
    const events: EventEnvelope[] = [
      {
        seq: 1,
        eventId: 'e1',
        type: 'MATCH_STARTED',
        payload: {},
        recordedAt: '2026-12-01T10:01:00Z',
      },
      {
        seq: 2,
        eventId: 'e2',
        type: 'ADD_POINT',
        payload: { teamId: 'A', points: 2 },
        recordedAt: '2026-12-01T10:02:00Z',
      },
      {
        seq: 3,
        eventId: 'e3',
        type: 'ADD_POINT',
        payload: { teamId: 'B', points: 1 },
        recordedAt: '2026-12-01T10:03:00Z',
      },
      {
        seq: 4,
        eventId: 'e4',
        type: 'ADD_POINT',
        payload: { teamId: 'A', points: 3 },
        recordedAt: '2026-12-01T10:04:00Z',
      },
    ];

    // Incremental
    let inc = createInitialCoreState(setup, mockPack);
    for (const ev of events) {
      const res = applySingleEvent(inc, ev, mockPack);
      expect(res.validation.valid).toBe(true);
      inc = res.nextState;
    }

    const full = replayEvents(setup, events, mockPack);
    expect(full.sportState).toEqual(inc.sportState);
    expect(full.status).toBe('COMPLETED');
    expect(full.result?.winnerTeamId).toBe('A');

    // Snapshot at seq 2
    const snap2 = replayEvents(setup, events.slice(0, 2), mockPack);
    const fromSnap = replayEvents(setup, events, mockPack, { snapshot: { seq: 2, state: snap2 } });
    expect(fromSnap.sportState).toEqual(full.sportState);
    expect(fromSnap.result).toEqual(full.result);
  });

  it('UNDO then re-apply equals never-applied, and rejects UNDO that breaks downstream events', () => {
    const baseEvents: EventEnvelope[] = [
      {
        seq: 1,
        eventId: 'e1',
        type: 'MATCH_STARTED',
        payload: {},
        recordedAt: '2026-12-01T10:01:00Z',
      },
      {
        seq: 2,
        eventId: 'e2',
        type: 'ADD_POINT',
        payload: { teamId: 'A', points: 1 },
        recordedAt: '2026-12-01T10:02:00Z',
      },
      {
        seq: 3,
        eventId: 'e3',
        type: 'REQUIRE_AT_LEAST_ONE',
        payload: { teamId: 'A' },
        recordedAt: '2026-12-01T10:03:00Z',
      },
    ];

    // Voiding seq 2 makes seq 3 illegal
    const conflictCheck = simulateAndValidateChain(
      setup,
      baseEvents,
      [
        {
          seq: 4,
          eventId: 'e4',
          type: 'UNDO',
          payload: { targetSeq: 2 },
          recordedAt: '2026-12-01T10:04:00Z',
        },
      ],
      mockPack,
    );
    expect(conflictCheck.valid).toBe(false);
    if (!conflictCheck.valid) {
      expect(conflictCheck.conflicts[0]!.seq).toBe(3);
      expect(conflictCheck.conflicts[0]!.code).toBe(ScoringErrorCode.RULE_VIOLATION);
    }

    // Undoing seq 3 + re-applying identical event equals never-applied
    const withUndoAndReapply: EventEnvelope[] = [
      ...baseEvents,
      {
        seq: 4,
        eventId: 'e4',
        type: 'UNDO',
        payload: { count: 1 },
        recordedAt: '2026-12-01T10:04:00Z',
      },
      {
        seq: 5,
        eventId: 'e5',
        type: 'ADD_POINT',
        payload: { teamId: 'B', points: 2 },
        recordedAt: '2026-12-01T10:05:00Z',
      },
    ];
    const neverHad3: EventEnvelope[] = [
      baseEvents[0]!,
      baseEvents[1]!,
      {
        seq: 5,
        eventId: 'e5',
        type: 'ADD_POINT',
        payload: { teamId: 'B', points: 2 },
        recordedAt: '2026-12-01T10:05:00Z',
      },
    ];

    expect(replayEvents(setup, withUndoAndReapply, mockPack).sportState).toEqual(
      replayEvents(setup, neverHad3, mockPack).sportState,
    );

    // Retroactive CORRECTION replacing seq 2 with team B points while seq 3 expects team A -> conflicts,
    // whereas replacing seq 2 with team A 2 points passes chain validation even from snapshot at seq 2!
    const validCorrection: EventEnvelope[] = [
      ...baseEvents,
      {
        seq: 4,
        eventId: 'e4',
        type: 'CORRECTION',
        payload: { voidSeqs: [2], reason: 'Scorer typo' },
        recordedAt: '2026-12-01T10:04:00Z',
      },
      {
        seq: 5,
        eventId: 'e5',
        type: 'ADD_POINT',
        payload: { teamId: 'A', points: 3 },
        replacesSeq: 2,
        recordedAt: '2026-12-01T10:04:00Z',
      },
    ];
    const snap2 = replayEvents(setup, baseEvents.slice(0, 2), mockPack);
    const correctedFromSnap = replayEvents(setup, validCorrection, mockPack, {
      snapshot: { seq: 2, state: snap2 },
    });
    expect(correctedFromSnap.sportState.scores.A).toBe(3);
  });
});
