import { describe, expect, it } from 'vitest';
import * as fc from 'fast-check';
import {
  aggregateStats,
  applySingleEvent,
  buildSportCatalogue,
  createInitialCoreState,
  cricketPack,
  CRICKET_STAT_DEFINITIONS,
  defaultPackRegistry,
  EventEnvelope,
  footballPack,
  GOAL_SPORT_STAT_DEFINITIONS,
  LifecycleEventType,
  MatchSetup,
  pickleballPack,
  projectMatch,
  RACKET_NET_STAT_DEFINITIONS,
  replayEvents,
  ScoringDepth,
  ScoringErrorCode,
  venueSportToPack,
} from '../src';
import { runScoringI18nCheck } from '../scripts/check-i18n.mjs';

function mkEv(
  seq: number,
  type: string,
  payload: Record<string, unknown>,
  tsOffsetSec = 0,
): EventEnvelope {
  const t = new Date(Date.parse('2026-12-01T10:00:00.000Z') + tsOffsetSec * 1000).toISOString();
  return {
    eventId: `ev-${seq}`,
    seq,
    type,
    payload,
    recordedAt: t,
    actorUserId: 'u1',
  };
}

describe('Group 1: Scoring Depth, Stat Definitions, Catalogue & i18n', () => {
  it('passes i18n key and placeholder parity check (en vs hi, no unused/missing keys)', () => {
    const res = runScoringI18nCheck();
    expect(res.errors).toEqual([]);
    expect(res.ok).toBe(true);
  });

  describe('Cricket Depth Modes (QUICK vs STANDARD vs DETAILED)', () => {
    const teams = [
      { teamId: 'A', name: 'Alpha', shortName: 'ALP' },
      { teamId: 'B', name: 'Beta', shortName: 'BET' },
    ];
    const participants = [
      { participantId: 'a1', displayName: 'A1', teamId: 'A', isGuest: false },
      { participantId: 'a2', displayName: 'A2', teamId: 'A', isGuest: false },
      { participantId: 'a3', displayName: 'A3', teamId: 'A', isGuest: false },
      { participantId: 'b1', displayName: 'B1', teamId: 'B', isGuest: false },
      { participantId: 'b2', displayName: 'B2', teamId: 'B', isGuest: false },
    ];

    const runCricketDepth = (depth: ScoringDepth) => {
      const resolved = defaultPackRegistry.resolveAndFreezeConfig(
        'CRICKET',
        'custom',
        {
          oversPerInnings: 2,
          playersPerSide: 3,
        },
        depth,
      );
      const setup: MatchSetup = {
        matchId: `crk-${depth}`,
        sport: 'CRICKET',
        variant: 'custom',
        ruleset: {
          packId: 'CRICKET',
          packVersion: resolved.pack.packVersion,
          config: resolved.config,
          depth,
        },
        scheduledAt: '2026-12-01T10:00:00.000Z',
        teams,
        participants,
      };
      const isQuick = depth === 'QUICK';
      const events: EventEnvelope[] = [
        mkEv(1, LifecycleEventType.MATCH_STARTED, {}),
        mkEv(
          2,
          'INNINGS_STARTED',
          isQuick
            ? { battingTeamId: 'A', bowlingTeamId: 'B' }
            : {
                battingTeamId: 'A',
                bowlingTeamId: 'B',
                strikerId: 'a1',
                nonStrikerId: 'a2',
                bowlerId: 'b1',
              },
        ),
        mkEv(3, 'BALL', { runsOffBat: 4 }),
        mkEv(4, 'BALL', { runsOffBat: 0, extras: { type: 'wide', runs: 1 } }),
        mkEv(5, 'BALL', { runsOffBat: 6 }),
        mkEv(6, 'BALL', {
          runsOffBat: 0,
          wicket: { type: 'caught', ...(depth === 'DETAILED' ? { fielderId: 'b2' } : {}) },
        }),
        ...(isQuick ? [] : [mkEv(7, 'BATTER_SELECTED', { batterId: 'a3' })]),
        mkEv(isQuick ? 7 : 8, 'BALL', { runsOffBat: 1 }),
        mkEv(isQuick ? 8 : 9, 'BALL', { runsOffBat: 0 }),
        mkEv(isQuick ? 9 : 10, 'BALL', { runsOffBat: 0 }),
        mkEv(isQuick ? 10 : 11, 'INNINGS_ENDED', { reason: 'DECLARED' }),
        mkEv(
          isQuick ? 11 : 12,
          'INNINGS_STARTED',
          isQuick
            ? { battingTeamId: 'B', bowlingTeamId: 'A' }
            : {
                battingTeamId: 'B',
                bowlingTeamId: 'A',
                strikerId: 'b1',
                nonStrikerId: 'b2',
                bowlerId: 'a1',
              },
        ),
        mkEv(isQuick ? 12 : 13, 'BALL', { runsOffBat: 6 }),
        mkEv(isQuick ? 13 : 14, 'BALL', { runsOffBat: 6 }),
        mkEv(isQuick ? 14 : 15, 'BALL', { runsOffBat: 4 }),
      ];
      const state = replayEvents(setup, events, cricketPack);
      const projections = projectMatch(state, cricketPack);
      return { state, projections };
    };

    it('produces identical team scores & results at QUICK, STANDARD and DETAILED', () => {
      const quick = runCricketDepth('QUICK');
      const standard = runCricketDepth('STANDARD');
      const detailed = runCricketDepth('DETAILED');

      expect(quick.projections.scoreboard.depth).toBe('QUICK');
      expect(standard.projections.scoreboard.depth).toBe('STANDARD');
      expect(detailed.projections.scoreboard.depth).toBe('DETAILED');

      expect(quick.state.result?.status).toBe('WIN');
      expect(quick.state.result?.winnerTeamId).toBe('B');
      expect(standard.state.result?.winnerTeamId).toBe('B');
      expect(detailed.state.result?.winnerTeamId).toBe('B');

      expect(Object.keys(quick.projections.participantStats)).toHaveLength(0);

      const stdKeys = CRICKET_STAT_DEFINITIONS.filter(d => d.availableAtDepth.includes('STANDARD'))
        .map(d => d.key)
        .sort();
      expect(Object.keys(standard.projections.participantStats.a1!.stats).sort()).toEqual(stdKeys);

      const detKeys = CRICKET_STAT_DEFINITIONS.filter(d => d.availableAtDepth.includes('DETAILED'))
        .map(d => d.key)
        .sort();
      expect(Object.keys(detailed.projections.participantStats.b2!.stats).sort()).toEqual(detKeys);
      expect(detailed.projections.participantStats.b2!.stats.catches).toBe(1);
    });
  });

  describe('Football & Racket/Net Depth Modes', () => {
    it('enforces attribution at DETAILED and ignores/omits stats at QUICK in Football', () => {
      const resolvedDet = defaultPackRegistry.resolveAndFreezeConfig(
        'FOOTBALL',
        '5-a-side',
        {},
        'DETAILED',
      );
      const setupDet: MatchSetup = {
        matchId: 'fb-det',
        sport: 'FOOTBALL',
        variant: '5-a-side',
        ruleset: {
          packId: 'FOOTBALL',
          packVersion: resolvedDet.pack.packVersion,
          config: resolvedDet.config,
          depth: 'DETAILED',
        },
        scheduledAt: '2026-12-01T10:00:00.000Z',
        teams: [
          { teamId: 'H', name: 'Home', shortName: 'H' },
          { teamId: 'A', name: 'Away', shortName: 'A' },
        ],
        participants: [
          { participantId: 'h1', displayName: 'H1', teamId: 'H', isGuest: false },
          { participantId: 'a1', displayName: 'A1', teamId: 'A', isGuest: false },
        ],
      };
      let st = createInitialCoreState(setupDet, footballPack);
      st = applySingleEvent(
        st,
        mkEv(1, LifecycleEventType.MATCH_STARTED, {}),
        footballPack,
      ).nextState;
      st = applySingleEvent(
        st,
        mkEv(2, 'PERIOD_STARTED', { periodNumber: 1 }),
        footballPack,
      ).nextState;

      // Missing scorerId rejected at DETAILED
      const badGoal = applySingleEvent(st, mkEv(3, 'GOAL', { teamId: 'H' }, 60), footballPack);
      expect(badGoal.validation.valid).toBe(false);

      // Missing participantId on FOUL rejected at DETAILED
      const badFoul = applySingleEvent(st, mkEv(3, 'FOUL', { teamId: 'H' }, 60), footballPack);
      expect(badFoul.validation.valid).toBe(false);

      st = applySingleEvent(
        st,
        mkEv(3, 'FOUL', { teamId: 'H', participantId: 'h1' }, 60),
        footballPack,
      ).nextState;
      st = applySingleEvent(
        st,
        mkEv(4, 'GOAL', { teamId: 'H', scorerId: 'h1' }, 120),
        footballPack,
      ).nextState;
      const projDet = projectMatch(st, footballPack, '2026-12-01T10:02:00.000Z');
      const detKeys = GOAL_SPORT_STAT_DEFINITIONS.filter(d =>
        d.availableAtDepth.includes('DETAILED'),
      )
        .map(d => d.key)
        .sort();
      expect(Object.keys(projDet.participantStats.h1!.stats).sort()).toEqual(detKeys);
      expect(projDet.participantStats.h1!.stats.foulsCommitted).toBe(1);
      expect(projDet.participantStats.h1!.stats.goals).toBe(1);

      // QUICK ignores individual attribution & produces empty participantStats
      const setupQuick: MatchSetup = {
        ...setupDet,
        matchId: 'fb-quick',
        ruleset: { ...setupDet.ruleset, depth: 'QUICK' },
      };
      const qState = replayEvents(
        setupQuick,
        [
          mkEv(1, LifecycleEventType.MATCH_STARTED, {}),
          mkEv(2, 'PERIOD_STARTED', { periodNumber: 1 }),
          mkEv(3, 'GOAL', { teamId: 'H', scorerId: 'h1' }, 60),
          mkEv(4, 'CARD', { teamId: 'A', cardType: 'YELLOW' }, 70),
          mkEv(5, 'PERIOD_ENDED', {}, 120),
          mkEv(6, 'PERIOD_STARTED', { periodNumber: 2 }, 130),
          mkEv(7, 'PERIOD_ENDED', {}, 250),
        ],
        footballPack,
      );
      const qProj = projectMatch(qState, footballPack);
      expect(qState.result?.winnerTeamId).toBe('H');
      expect(Object.keys(qProj.participantStats)).toHaveLength(0);
    });

    it('enforces participantId at DETAILED and matches RACKET_NET_STAT_DEFINITIONS in Badminton/Pickleball', () => {
      const resolved = defaultPackRegistry.resolveAndFreezeConfig(
        'PICKLEBALL',
        'singles_sideout_11',
        { pointsToWinSet: 4 },
        'DETAILED',
      );
      const setup: MatchSetup = {
        matchId: 'pb-det',
        sport: 'PICKLEBALL',
        variant: 'singles_sideout_11',
        ruleset: {
          packId: 'PICKLEBALL',
          packVersion: resolved.pack.packVersion,
          config: resolved.config,
          depth: 'DETAILED',
        },
        scheduledAt: '2026-12-01T10:00:00.000Z',
        teams: [
          { teamId: 'P1', name: 'P1', shortName: 'P1' },
          { teamId: 'P2', name: 'P2', shortName: 'P2' },
        ],
        participants: [
          { participantId: 'u1', displayName: 'U1', teamId: 'P1', isGuest: false },
          { participantId: 'u2', displayName: 'U2', teamId: 'P2', isGuest: false },
        ],
      };
      let st = createInitialCoreState(setup, pickleballPack);
      st = applySingleEvent(
        st,
        mkEv(1, LifecycleEventType.MATCH_STARTED, {}),
        pickleballPack,
      ).nextState;
      const missingPid = applySingleEvent(
        st,
        mkEv(2, 'POINT', { winnerTeamId: 'P1' }),
        pickleballPack,
      );
      expect(missingPid.validation.valid).toBe(false);

      st = applySingleEvent(
        st,
        mkEv(2, 'POINT', { winnerTeamId: 'P1', participantId: 'u1', detail: 'ace' }),
        pickleballPack,
      ).nextState;
      const proj = projectMatch(st, pickleballPack);
      const expectedKeys = RACKET_NET_STAT_DEFINITIONS.filter(d =>
        d.availableAtDepth.includes('DETAILED'),
      )
        .map(d => d.key)
        .sort();
      expect(Object.keys(proj.participantStats.u1!.stats).sort()).toEqual(expectedKeys);
      expect(proj.participantStats.u1!.stats.aces).toBe(1);
    });
  });

  describe('DEPTH_CHANGED Upgrade & Downgrade Rules', () => {
    it('rejects upgrading QUICK -> STANDARD after lower-attribution events, allows downgrade and safe upgrade', () => {
      const resolved = defaultPackRegistry.resolveAndFreezeConfig(
        'FOOTBALL',
        '5-a-side',
        {},
        'QUICK',
      );
      const setup: MatchSetup = {
        matchId: 'depth-upg',
        sport: 'FOOTBALL',
        variant: '5-a-side',
        ruleset: {
          packId: 'FOOTBALL',
          packVersion: resolved.pack.packVersion,
          config: resolved.config,
          depth: 'QUICK',
        },
        scheduledAt: '2026-12-01T10:00:00.000Z',
        teams: [
          { teamId: 'H', name: 'Home', shortName: 'H' },
          { teamId: 'A', name: 'Away', shortName: 'A' },
        ],
        participants: [
          { participantId: 'h1', displayName: 'H1', teamId: 'H', isGuest: false },
          { participantId: 'a1', displayName: 'A1', teamId: 'A', isGuest: false },
        ],
      };

      // Pre-start can switch freely QUICK -> DETAILED
      let pre = createInitialCoreState(setup, footballPack);
      pre = applySingleEvent(
        pre,
        mkEv(1, LifecycleEventType.DEPTH_CHANGED, { depth: 'DETAILED' }),
        footballPack,
      ).nextState;
      expect(pre.setup.ruleset.depth).toBe('DETAILED');

      // Live match starting QUICK and scoring a goal without attribution cannot upgrade to STANDARD
      let liveQ = createInitialCoreState(setup, footballPack);
      liveQ = applySingleEvent(
        liveQ,
        mkEv(1, LifecycleEventType.MATCH_STARTED, {}),
        footballPack,
      ).nextState;
      liveQ = applySingleEvent(
        liveQ,
        mkEv(2, 'PERIOD_STARTED', { periodNumber: 1 }),
        footballPack,
      ).nextState;
      liveQ = applySingleEvent(liveQ, mkEv(3, 'GOAL', { teamId: 'H' }, 30), footballPack).nextState;

      const failedUpgrade = applySingleEvent(
        liveQ,
        mkEv(4, LifecycleEventType.DEPTH_CHANGED, { depth: 'STANDARD' }, 40),
        footballPack,
      );
      expect(failedUpgrade.validation.valid).toBe(false);
      if (!failedUpgrade.validation.valid) {
        expect(failedUpgrade.validation.code).toBe(ScoringErrorCode.CANNOT_UPGRADE_DEPTH);
      }

      // Live DETAILED match CAN always downgrade to QUICK
      let liveD = createInitialCoreState(
        { ...setup, ruleset: { ...setup.ruleset, depth: 'DETAILED' } },
        footballPack,
      );
      liveD = applySingleEvent(
        liveD,
        mkEv(1, LifecycleEventType.MATCH_STARTED, {}),
        footballPack,
      ).nextState;
      liveD = applySingleEvent(
        liveD,
        mkEv(2, 'PERIOD_STARTED', { periodNumber: 1 }),
        footballPack,
      ).nextState;
      liveD = applySingleEvent(
        liveD,
        mkEv(3, 'GOAL', { teamId: 'H', scorerId: 'h1' }, 30),
        footballPack,
      ).nextState;
      liveD = applySingleEvent(
        liveD,
        mkEv(4, LifecycleEventType.DEPTH_CHANGED, { depth: 'QUICK' }, 40),
        footballPack,
      ).nextState;
      expect(liveD.setup.ruleset.depth).toBe('QUICK');
    });
  });

  describe('aggregateStats Associativity & RATIO Property Tests', () => {
    it('satisfies associativity for SUM/MAX/MIN and computes RATIO from summed totals (never average of ratios)', () => {
      fc.assert(
        fc.property(
          fc.array(
            fc.record({
              runs: fc.integer({ min: 0, max: 150 }),
              ballsFaced: fc.integer({ min: 1, max: 120 }),
              wickets: fc.integer({ min: 0, max: 6 }),
              longestStreak: fc.integer({ min: 0, max: 20 }),
            }),
            { minLength: 2, maxLength: 15 },
          ),
          rows => {
            const defs = [
              CRICKET_STAT_DEFINITIONS.find(d => d.key === 'runs')!,
              CRICKET_STAT_DEFINITIONS.find(d => d.key === 'ballsFaced')!,
              CRICKET_STAT_DEFINITIONS.find(d => d.key === 'strikeRate')!,
              RACKET_NET_STAT_DEFINITIONS.find(d => d.key === 'longestStreak')!,
            ];

            const whole = aggregateStats(defs, rows);
            const mid = Math.floor(rows.length / 2);
            const left = aggregateStats(defs, rows.slice(0, mid));
            const right = aggregateStats(defs, rows.slice(mid));

            expect(whole.runs).toBe(left.runs! + right.runs!);
            expect(whole.ballsFaced).toBe(left.ballsFaced! + right.ballsFaced!);
            expect(whole.longestStreak).toBe(Math.max(left.longestStreak!, right.longestStreak!));

            const totalRuns = rows.reduce((s, r) => s + r.runs, 0);
            const totalBalls = rows.reduce((s, r) => s + r.ballsFaced, 0);
            const expectedSR = Number(((totalRuns * 100) / totalBalls).toFixed(2));
            expect(whole.strikeRate).toBe(expectedSR);
          },
        ),
        { numRuns: 50 },
      );

      // Explicitly prove RATIO != average of ratios
      const agg = aggregateStats(CRICKET_STAT_DEFINITIONS, [
        { runs: 0, ballsFaced: 1 },
        { runs: 100, ballsFaced: 50 },
      ]);
      expect(agg.strikeRate).toBe(196.08);
    });
  });

  describe('Sport Catalogue & venueSportToPack', () => {
    it('resolves every canonical owner venue sport (S1+S2) cleanly and falls back with warning for unregistered sports', () => {
      const canonicalVenueSports = [
        'CRICKET',
        'FOOTBALL',
        'BADMINTON',
        'TENNIS',
        'PADEL',
        'TABLE_TENNIS',
        'PICKLEBALL',
        'BASKETBALL',
        'VOLLEYBALL',
        'KABADDI',
        'HOCKEY',
      ];
      for (const s of canonicalVenueSports) {
        const m = venueSportToPack(s, defaultPackRegistry);
        expect(m.packId).toBe(s);
        expect(m.warning).toBeUndefined();
      }

      expect(venueSportToPack('BASKETBALL_3X3', defaultPackRegistry)).toMatchObject({
        packId: 'BASKETBALL',
        variant: 'fiba_3x3',
      });
      expect(venueSportToPack('KHO_KHO', defaultPackRegistry)).toMatchObject({
        packId: 'CUSTOM_POINTS',
        variant: 'kho_kho',
      });

      const fallback = venueSportToPack('SWIMMING', defaultPackRegistry);
      expect(fallback.packId).toBe('CUSTOM_POINTS');
      expect(fallback.warning).toBeTruthy();

      const catalogue = buildSportCatalogue(defaultPackRegistry, [
        ...canonicalVenueSports,
        'CUSTOM_POINTS',
        'SWIMMING',
      ]);
      expect(catalogue.find(c => c.key === 'CRICKET')?.scorable).toBe(true);
      expect(catalogue.find(c => c.key === 'CRICKET')?.defaultDepth).toBe('DETAILED');
      expect(
        catalogue
          .find(c => c.key === 'CUSTOM_POINTS')
          ?.variants.some(v => v.variantId === 'kho_kho'),
      ).toBe(true);
      const swimEntry = catalogue.find(c => c.key === 'SWIMMING');
      expect(swimEntry?.scorable).toBe(true);
      expect(swimEntry?.packId).toBe('CUSTOM_POINTS');
      expect(swimEntry?.warning).toBeTruthy();
    });
  });
});
