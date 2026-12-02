import { describe, expect, it } from 'vitest';
import * as fc from 'fast-check';
import {
  applySingleEvent,
  badmintonPack,
  basketballPack,
  createInitialCoreState,
  cricketPack,
  customPointsPack,
  defaultPackRegistry,
  EventEnvelope,
  footballPack,
  hockeyPack,
  kabaddiPack,
  LifecycleEventType,
  MatchSetup,
  projectMatch,
  replayEvents,
  ScoringDepth,
  simulateAndValidateChain,
  SportPack,
  volleyballPack,
} from '../src';

function mkEv(
  seq: number,
  type: string,
  payload: Record<string, unknown>,
  offsetSec = seq * 10,
): EventEnvelope {
  return {
    eventId: `eq-${seq}-${type}`,
    seq,
    type,
    payload,
    recordedAt: new Date(Date.parse('2026-12-01T10:00:00.000Z') + offsetSec * 1000).toISOString(),
    actorUserId: 'scorer-eq',
  };
}

function makeSetup(
  sport: string,
  variant: string,
  depth: ScoringDepth,
  teamCountPerSide: number,
  configOverrides: Record<string, unknown> = {},
): MatchSetup {
  const resolved = defaultPackRegistry.resolveAndFreezeConfig(
    sport,
    variant,
    configOverrides,
    depth,
  );
  const participants = [
    ...Array.from({ length: teamCountPerSide }, (_, i) => ({
      participantId: `a${i + 1}`,
      displayName: `Alpha ${i + 1}`,
      teamId: 'A',
      role: i === teamCountPerSide - 1 && sport === 'VOLLEYBALL' ? 'LIBERO' : undefined,
      isGuest: false,
    })),
    ...Array.from({ length: teamCountPerSide }, (_, i) => ({
      participantId: `b${i + 1}`,
      displayName: `Beta ${i + 1}`,
      teamId: 'B',
      role: i === teamCountPerSide - 1 && sport === 'VOLLEYBALL' ? 'LIBERO' : undefined,
      isGuest: false,
    })),
  ];

  return {
    matchId: `eq-${sport}-${variant}-${depth}`,
    sport,
    variant,
    ruleset: {
      packId: resolved.pack.sportId,
      packVersion: resolved.pack.packVersion,
      depth,
      config: resolved.config,
    },
    scheduledAt: '2026-12-01T10:00:00.000Z',
    teams: [
      { teamId: 'A', name: 'Alpha', shortName: 'ALP' },
      { teamId: 'B', name: 'Beta', shortName: 'BET' },
    ],
    participants,
  };
}

function assertAllEquivalences(
  label: string,
  pack: SportPack<any, any>,
  setup: MatchSetup,
  events: EventEnvelope[],
  undoTargetSeq?: number,
) {
  const lastTs = events[events.length - 1]?.recordedAt;
  const fullState = replayEvents(setup, events, pack, { asOf: lastTs });
  const fullProj = projectMatch(fullState, pack, lastTs);

  // 1) Replay === Incremental step-by-step application
  let incState = createInitialCoreState(setup, pack);
  for (const e of events) {
    const step = applySingleEvent(incState, e, pack, e.recordedAt);
    expect(
      step.validation.valid,
      `${label} incremental step ${e.seq} (${e.type}) failed: ${step.validation.valid ? '' : step.validation.code}`,
    ).toBe(true);
    incState = step.nextState;
  }
  const incProj = projectMatch(incState, pack, lastTs);
  expect(incProj.scoreboard.teams).toEqual(fullProj.scoreboard.teams);
  expect(incState.result?.winnerTeamId).toBe(fullState.result?.winnerTeamId);
  expect(incState.result?.status).toBe(fullState.result?.status);
  expect(incProj.participantStats).toEqual(fullProj.participantStats);

  // 2) Snapshot (mid-match) + tail replay === Full replay
  const midIdx = Math.max(1, Math.floor(events.length / 2));
  const midEvents = events.slice(0, midIdx);
  const midState = replayEvents(setup, midEvents, pack);
  const snapState = replayEvents(setup, events, pack, {
    snapshot: { seq: midEvents[midEvents.length - 1]!.seq, state: midState },
    asOf: lastTs,
  });
  const snapProj = projectMatch(snapState, pack, lastTs);
  expect(snapProj.scoreboard.teams).toEqual(fullProj.scoreboard.teams);
  expect(snapState.result).toEqual(fullState.result);
  expect(snapProj.participantStats).toEqual(fullProj.participantStats);

  // 3) Undo then re-apply equivalence (if targetSeq supplied)
  if (undoTargetSeq !== undefined) {
    const targetEv = events.find(e => e.seq === undoTargetSeq)!;
    const prefix = events.filter(e => e.seq <= undoTargetSeq);
    const tailAfterTarget = events.filter(e => e.seq > undoTargetSeq);
    let nextSeq = (prefix[prefix.length - 1]?.seq || 0) + 1;
    const undoEv = mkEv(
      nextSeq++,
      LifecycleEventType.UNDO,
      {
        targetSeq: undoTargetSeq,
        reason: 'revert and replay check',
      },
      nextSeq * 10,
    );
    const reappliedTarget: EventEnvelope = {
      ...targetEv,
      eventId: `${targetEv.eventId}-reapply`,
      seq: nextSeq++,
      recordedAt: new Date(Date.parse(undoEv.recordedAt) + 5000).toISOString(),
    };
    const shiftedTail = tailAfterTarget.map((e, i) => ({
      ...e,
      seq: nextSeq + i,
    }));
    const undoChain = [...prefix, undoEv, reappliedTarget, ...shiftedTail];
    const check = simulateAndValidateChain(
      setup,
      [...prefix],
      [undoEv, reappliedTarget, ...shiftedTail],
      pack,
    );
    expect(check.valid, `${label} undo+reapply chain failed`).toBe(true);
    const reappliedState = replayEvents(setup, undoChain, pack, {
      asOf: undoChain[undoChain.length - 1]!.recordedAt,
    });
    const reappliedProj = projectMatch(
      reappliedState,
      pack,
      undoChain[undoChain.length - 1]!.recordedAt,
    );
    expect(reappliedProj.scoreboard.teams).toEqual(fullProj.scoreboard.teams);
    expect(reappliedState.result?.status).toBe(fullState.result?.status);
    expect(reappliedState.result?.winnerTeamId).toBe(fullState.result?.winnerTeamId);
    expect(reappliedProj.participantStats).toEqual(fullProj.participantStats);
  }
}

describe('All-Pack Equivalences (3-Depth, Replay=Incremental, Snapshot=Full, Undo+Reapply) & S2 Property Fuzz', () => {
  it('1. Same game across QUICK, STANDARD, and DETAILED yields identical scoreboard & result for ALL 8 packs', () => {
    // a) CRICKET
    const cricketBuilder = (d: ScoringDepth): EventEnvelope[] => {
      const isQ = d === 'QUICK';
      return [
        mkEv(1, LifecycleEventType.MATCH_STARTED, {}),
        mkEv(
          2,
          'INNINGS_STARTED',
          isQ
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
        mkEv(4, 'BALL', { runsOffBat: 6 }),
        mkEv(5, 'INNINGS_ENDED', { reason: 'DECLARED' }),
        mkEv(
          6,
          'INNINGS_STARTED',
          isQ
            ? { battingTeamId: 'B', bowlingTeamId: 'A' }
            : {
                battingTeamId: 'B',
                bowlingTeamId: 'A',
                strikerId: 'b1',
                nonStrikerId: 'b2',
                bowlerId: 'a1',
              },
        ),
        mkEv(7, 'BALL', { runsOffBat: 4 }),
        mkEv(8, 'INNINGS_ENDED', { reason: 'DECLARED' }),
      ];
    };
    const cricketRes = (['QUICK', 'STANDARD', 'DETAILED'] as const).map(depth => {
      const setup = makeSetup('CRICKET', 'custom', depth, 3, {
        oversPerInnings: 2,
        playersPerSide: 3,
      });
      return projectMatch(replayEvents(setup, cricketBuilder(depth), cricketPack), cricketPack);
    });
    expect(cricketRes[0]!.scoreboard.teams).toEqual(cricketRes[2]!.scoreboard.teams);
    expect(cricketRes[1]!.scoreboard.teams).toEqual(cricketRes[2]!.scoreboard.teams);
    expect(cricketRes[0]!.scoreboard.result?.winnerTeamId).toBe('A');
    expect(cricketRes[2]!.scoreboard.result?.winnerTeamId).toBe('A');
    expect(Object.keys(cricketRes[0]!.participantStats)).toHaveLength(0);
    expect(cricketRes[2]!.participantStats.a1).toBeDefined();

    // b) FOOTBALL
    const fbBuilder = (d: ScoringDepth): EventEnvelope[] => [
      mkEv(1, LifecycleEventType.MATCH_STARTED, {}),
      mkEv(2, 'PERIOD_STARTED', { periodNumber: 1, periodType: 'REGULAR' }),
      mkEv(3, 'GOAL', {
        teamId: 'A',
        scorerId: d === 'QUICK' ? undefined : 'a1',
        assistId: d === 'DETAILED' ? 'a2' : undefined,
      }),
      mkEv(4, 'PERIOD_ENDED', {}),
      mkEv(5, 'PERIOD_STARTED', { periodNumber: 2, periodType: 'REGULAR' }),
      mkEv(6, 'GOAL', { teamId: 'A', scorerId: d === 'QUICK' ? undefined : 'a2' }),
      mkEv(7, 'GOAL', { teamId: 'B', scorerId: d === 'QUICK' ? undefined : 'b1' }),
      mkEv(8, 'PERIOD_ENDED', {}),
    ];
    const fbRes = (['QUICK', 'STANDARD', 'DETAILED'] as const).map(d =>
      projectMatch(
        replayEvents(makeSetup('FOOTBALL', '5-a-side', d, 5), fbBuilder(d), footballPack),
        footballPack,
      ),
    );
    expect(fbRes[0]!.scoreboard.teams).toEqual(fbRes[1]!.scoreboard.teams);
    expect(fbRes[1]!.scoreboard.teams).toEqual(fbRes[2]!.scoreboard.teams);
    expect(fbRes[0]!.scoreboard.result?.winnerTeamId).toBe('A');
    expect(Object.keys(fbRes[0]!.participantStats)).toHaveLength(0);
    expect(fbRes[2]!.participantStats.a2?.stats.assists).toBe(1);

    // c) RACKET/NET (Badminton 1-set game)
    const badBuilder = (d: ScoringDepth): EventEnvelope[] => {
      const evs: EventEnvelope[] = [mkEv(1, LifecycleEventType.MATCH_STARTED, {})];
      for (let i = 0; i < 5; i++) {
        evs.push(
          mkEv(evs.length + 1, 'POINT', {
            winnerTeamId: 'A',
            participantId: d === 'QUICK' ? undefined : 'a1',
            detail: d === 'DETAILED' ? 'winner' : 'normal',
          }),
        );
      }
      return evs;
    };
    const badRes = (['QUICK', 'STANDARD', 'DETAILED'] as const).map(d =>
      projectMatch(
        replayEvents(
          makeSetup('BADMINTON', 'singles', d, 2, {
            bestOfSets: 1,
            pointsToWinSet: 5,
            setCapPoints: 11,
          }),
          badBuilder(d),
          badmintonPack,
        ),
        badmintonPack,
      ),
    );
    expect(badRes[0]!.scoreboard.teams).toEqual(badRes[1]!.scoreboard.teams);
    expect(badRes[1]!.scoreboard.teams).toEqual(badRes[2]!.scoreboard.teams);
    expect(badRes[0]!.scoreboard.result?.winnerTeamId).toBe('A');

    // d) BASKETBALL
    const bbBuilder = (d: ScoringDepth): EventEnvelope[] => [
      mkEv(1, LifecycleEventType.MATCH_STARTED, {}),
      mkEv(2, 'PERIOD_STARTED', { periodNumber: 1, periodType: 'REGULAR' }, 0),
      mkEv(
        3,
        'POINTS',
        {
          teamId: 'A',
          points: 3,
          playerId: d === 'QUICK' ? undefined : 'a1',
          assistId: d === 'DETAILED' ? 'a2' : undefined,
        },
        30,
      ),
      mkEv(4, 'POINTS', { teamId: 'B', points: 2, playerId: d === 'QUICK' ? undefined : 'b1' }, 60),
      mkEv(5, 'PERIOD_ENDED', {}, 90),
    ];
    const bbRes = (['QUICK', 'STANDARD', 'DETAILED'] as const).map(d =>
      projectMatch(
        replayEvents(
          makeSetup('BASKETBALL', 'fiba_5v5', d, 5, { periods: 1, allowDraw: false }),
          bbBuilder(d),
          basketballPack,
        ),
        basketballPack,
      ),
    );
    expect(bbRes[0]!.scoreboard.teams).toEqual(bbRes[1]!.scoreboard.teams);
    expect(bbRes[1]!.scoreboard.teams).toEqual(bbRes[2]!.scoreboard.teams);
    expect(bbRes[0]!.scoreboard.result?.winnerTeamId).toBe('A');
    expect(Object.keys(bbRes[0]!.participantStats)).toHaveLength(0);
    expect(bbRes[2]!.participantStats.a2?.stats.assists).toBe(1);

    // e) KABADDI (including derived ALL-OUT at all 3 depths)
    const kabBuilder = (d: ScoringDepth): EventEnvelope[] => [
      mkEv(1, LifecycleEventType.MATCH_STARTED, {}),
      mkEv(2, 'HALF_STARTED', { halfNumber: 1 }, 0),
      mkEv(
        3,
        'RAID',
        {
          raidingTeamId: 'A',
          raiderId: d === 'QUICK' ? undefined : 'a1',
          outcome: 'SUCCESSFUL',
          raidType: d === 'DETAILED' ? 'TOUCH' : undefined,
          defendersOutCount: d === 'DETAILED' ? undefined : 4,
          defendersOutIds: d === 'DETAILED' ? ['b1', 'b2', 'b3', 'b4'] : undefined,
          bonus: true,
        },
        20,
      ),
      mkEv(4, 'HALF_ENDED', {}, 1200),
    ];
    const kabRes = (['QUICK', 'STANDARD', 'DETAILED'] as const).map(d =>
      projectMatch(
        replayEvents(
          makeSetup('KABADDI', 'pro', d, 7, { halves: 1, allowDraw: false }),
          kabBuilder(d),
          kabaddiPack,
        ),
        kabaddiPack,
      ),
    );
    expect(kabRes[0]!.scoreboard.teams).toEqual(kabRes[1]!.scoreboard.teams);
    expect(kabRes[1]!.scoreboard.teams).toEqual(kabRes[2]!.scoreboard.teams);
    expect(kabRes[0]!.scoreboard.result?.winnerTeamId).toBe('A');

    // f) HOCKEY
    const hkBuilder = (d: ScoringDepth): EventEnvelope[] => [
      mkEv(1, LifecycleEventType.MATCH_STARTED, {}),
      mkEv(2, 'PERIOD_STARTED', { periodNumber: 1 }, 0),
      mkEv(
        3,
        'GOAL',
        {
          teamId: 'A',
          goalType: 'penalty_corner',
          scorerId: d === 'QUICK' ? undefined : 'a1',
          assistId: d === 'DETAILED' ? 'a2' : undefined,
        },
        40,
      ),
      mkEv(4, 'PERIOD_ENDED', {}, 900),
      mkEv(5, 'PERIOD_STARTED', { periodNumber: 2 }, 950),
      mkEv(6, 'PERIOD_ENDED', {}, 1850),
    ];
    const hkRes = (['QUICK', 'STANDARD', 'DETAILED'] as const).map(d =>
      projectMatch(
        replayEvents(makeSetup('HOCKEY', 'field', d, 6, { periods: 2 }), hkBuilder(d), hockeyPack),
        hockeyPack,
      ),
    );
    expect(hkRes[0]!.scoreboard.teams).toEqual(hkRes[1]!.scoreboard.teams);
    expect(hkRes[1]!.scoreboard.teams).toEqual(hkRes[2]!.scoreboard.teams);
    expect(hkRes[0]!.scoreboard.result?.winnerTeamId).toBe('A');

    // g) VOLLEYBALL S2
    const vbBuilder = (d: ScoringDepth): EventEnvelope[] => {
      const evs: EventEnvelope[] = [mkEv(1, LifecycleEventType.MATCH_STARTED, {})];
      for (let i = 0; i < 6; i++) {
        evs.push(
          mkEv(evs.length + 1, 'POINT', {
            winnerTeamId: 'A',
            participantId: d === 'QUICK' ? undefined : 'a1',
            detail: d === 'DETAILED' ? 'ace' : 'normal',
          }),
        );
      }
      return evs;
    };
    const vbRes = (['QUICK', 'STANDARD', 'DETAILED'] as const).map(d =>
      projectMatch(
        replayEvents(
          makeSetup('VOLLEYBALL', 'indoor_bo5', d, 7, {
            bestOfSets: 1,
            pointsToWinSet: 6,
            decidingSetPoints: 6,
            trackRotation: false,
            liberoEnabled: false,
          }),
          vbBuilder(d),
          volleyballPack,
        ),
        volleyballPack,
      ),
    );
    expect(vbRes[0]!.scoreboard.teams).toEqual(vbRes[1]!.scoreboard.teams);
    expect(vbRes[1]!.scoreboard.teams).toEqual(vbRes[2]!.scoreboard.teams);
    expect(vbRes[0]!.scoreboard.result?.winnerTeamId).toBe('A');

    // h) CUSTOM_POINTS (Kho-Kho preset)
    const cpBuilder = (d: ScoringDepth): EventEnvelope[] => [
      mkEv(1, LifecycleEventType.MATCH_STARTED, {}),
      mkEv(2, 'PERIOD_STARTED', { periodNumber: 1 }, 0),
      mkEv(
        3,
        'SCORE_ADDED',
        { teamId: 'A', pointTypeId: 'pole_dive', participantId: d === 'QUICK' ? undefined : 'a1' },
        20,
      ),
      mkEv(4, 'PERIOD_ENDED', {}, 540),
    ];
    const cpRes = (['QUICK', 'STANDARD', 'DETAILED'] as const).map(d =>
      projectMatch(
        replayEvents(
          makeSetup('CUSTOM_POINTS', 'kho_kho', d, 9, { periodsOrSets: 1 }),
          cpBuilder(d),
          customPointsPack,
        ),
        customPointsPack,
      ),
    );
    expect(cpRes[0]!.scoreboard.teams).toEqual(cpRes[1]!.scoreboard.teams);
    expect(cpRes[1]!.scoreboard.teams).toEqual(cpRes[2]!.scoreboard.teams);
    expect(cpRes[0]!.scoreboard.result?.winnerTeamId).toBe('A');
  });

  it('2. replay === incremental, snapshot === full, and UNDO+reapply equivalence across ALL 8 packs (incl. Kabaddi derived ALL_OUT & REVIVAL)', () => {
    // CRICKET
    assertAllEquivalences(
      'Cricket',
      cricketPack,
      makeSetup('CRICKET', 'custom', 'DETAILED', 4, { oversPerInnings: 2, playersPerSide: 4 }),
      [
        mkEv(1, LifecycleEventType.MATCH_STARTED, {}),
        mkEv(2, 'INNINGS_STARTED', {
          battingTeamId: 'A',
          bowlingTeamId: 'B',
          strikerId: 'a1',
          nonStrikerId: 'a2',
          bowlerId: 'b1',
        }),
        mkEv(3, 'BALL', { runsOffBat: 4 }),
        mkEv(4, 'BALL', { runsOffBat: 6 }),
        mkEv(5, 'INNINGS_ENDED', { reason: 'DECLARED' }),
      ],
      3,
    );

    // FOOTBALL
    assertAllEquivalences(
      'Football',
      footballPack,
      makeSetup('FOOTBALL', '5-a-side', 'DETAILED', 5),
      [
        mkEv(1, LifecycleEventType.MATCH_STARTED, {}),
        mkEv(2, 'PERIOD_STARTED', { periodNumber: 1, periodType: 'REGULAR' }),
        mkEv(3, 'GOAL', { teamId: 'A', scorerId: 'a1', assistId: 'a2', goalType: 'regular' }),
        mkEv(4, 'GOAL', { teamId: 'B', scorerId: 'b1', goalType: 'regular' }),
        mkEv(5, 'PERIOD_ENDED', {}),
        mkEv(6, 'PERIOD_STARTED', { periodNumber: 2, periodType: 'REGULAR' }),
        mkEv(7, 'GOAL', { teamId: 'A', scorerId: 'a2', goalType: 'regular' }),
        mkEv(8, 'PERIOD_ENDED', {}),
      ],
      3,
    );

    // RACKET/NET (Badminton + Volleyball S2 rotation)
    assertAllEquivalences(
      'Badminton',
      badmintonPack,
      makeSetup('BADMINTON', 'singles', 'DETAILED', 2, {
        bestOfSets: 1,
        pointsToWinSet: 4,
        setCapPoints: 11,
      }),
      [
        mkEv(1, LifecycleEventType.MATCH_STARTED, {}),
        mkEv(2, 'POINT', { winnerTeamId: 'A', participantId: 'a1' }),
        mkEv(3, 'POINT', { winnerTeamId: 'B', participantId: 'b1' }),
        mkEv(4, 'POINT', { winnerTeamId: 'A', participantId: 'a1' }),
        mkEv(5, 'POINT', { winnerTeamId: 'A', participantId: 'a1' }),
        mkEv(6, 'POINT', { winnerTeamId: 'A', participantId: 'a1' }),
      ],
      3,
    );

    assertAllEquivalences(
      'Volleyball S2',
      volleyballPack,
      makeSetup('VOLLEYBALL', 'indoor_bo5', 'DETAILED', 7, {
        bestOfSets: 1,
        pointsToWinSet: 4,
        decidingSetPoints: 4,
        trackRotation: true,
        liberoEnabled: true,
      }),
      [
        mkEv(1, LifecycleEventType.MATCH_STARTED, {}),
        mkEv(2, 'LINEUP_SET', {
          teamId: 'A',
          positions: ['a1', 'a2', 'a3', 'a4', 'a5', 'a6'],
          liberoId: 'a7',
        }),
        mkEv(3, 'LINEUP_SET', {
          teamId: 'B',
          positions: ['b1', 'b2', 'b3', 'b4', 'b5', 'b6'],
          liberoId: 'b7',
        }),
        mkEv(4, 'POINT', { winnerTeamId: 'B', participantId: 'b1' }),
        mkEv(5, 'POINT', { winnerTeamId: 'A', participantId: 'a2' }),
        mkEv(6, 'POINT', { winnerTeamId: 'A', participantId: 'a3' }),
        mkEv(7, 'POINT', { winnerTeamId: 'A', participantId: 'a4' }),
        mkEv(8, 'POINT', { winnerTeamId: 'A', participantId: 'a5' }),
      ],
      5,
    );

    // BASKETBALL
    assertAllEquivalences(
      'Basketball',
      basketballPack,
      makeSetup('BASKETBALL', 'fiba_5v5', 'DETAILED', 5, { periods: 1 }),
      [
        mkEv(1, LifecycleEventType.MATCH_STARTED, {}),
        mkEv(2, 'PERIOD_STARTED', { periodNumber: 1, periodType: 'REGULAR' }, 0),
        mkEv(3, 'POINTS', { teamId: 'A', points: 3, playerId: 'a1', assistId: 'a2' }, 15),
        mkEv(4, 'POINTS', { teamId: 'B', points: 2, playerId: 'b1' }, 30),
        mkEv(5, 'STAT_EVENT', { teamId: 'A', playerId: 'a3', statType: 'REBOUND' }, 45),
        mkEv(6, 'PERIOD_ENDED', {}, 600),
      ],
      3,
    );

    // HOCKEY
    assertAllEquivalences(
      'Hockey',
      hockeyPack,
      makeSetup('HOCKEY', 'field', 'DETAILED', 6, { periods: 2 }),
      [
        mkEv(1, LifecycleEventType.MATCH_STARTED, {}),
        mkEv(2, 'PERIOD_STARTED', { periodNumber: 1 }, 0),
        mkEv(3, 'GOAL', { teamId: 'A', goalType: 'field', scorerId: 'a1', assistId: 'a2' }, 30),
        mkEv(4, 'CARD', { teamId: 'B', participantId: 'b1', cardType: 'GREEN' }, 60),
        mkEv(5, 'GOAL', { teamId: 'B', goalType: 'penalty_stroke', scorerId: 'b2' }, 100),
        mkEv(6, 'PERIOD_ENDED', {}, 900),
        mkEv(7, 'PERIOD_STARTED', { periodNumber: 2 }, 950),
        mkEv(8, 'PERIOD_ENDED', {}, 1850),
      ],
      3,
    );

    // CUSTOM_POINTS
    assertAllEquivalences(
      'Custom Kho-Kho',
      customPointsPack,
      makeSetup('CUSTOM_POINTS', 'kho_kho', 'DETAILED', 9, { periodsOrSets: 2 }),
      [
        mkEv(1, LifecycleEventType.MATCH_STARTED, {}),
        mkEv(2, 'PERIOD_STARTED', { periodNumber: 1 }, 0),
        mkEv(3, 'SCORE_ADDED', { teamId: 'A', pointTypeId: 'touch', participantId: 'a1' }, 20),
        mkEv(4, 'SCORE_ADDED', { teamId: 'A', pointTypeId: 'pole_dive', participantId: 'a2' }, 40),
        mkEv(5, 'PERIOD_ENDED', {}, 540),
        mkEv(6, 'PERIOD_STARTED', { periodNumber: 2 }, 600),
        mkEv(7, 'SCORE_ADDED', { teamId: 'B', pointTypeId: 'touch', participantId: 'b1' }, 620),
        mkEv(8, 'PERIOD_ENDED', {}, 1140),
      ],
      4,
    );

    // KABADDI: Derived ALL_OUT + REVIVAL undo-then-reapply exact equivalence
    const kabSetup = makeSetup('KABADDI', 'pro', 'DETAILED', 7, { halves: 1, allowDraw: false });
    const kabEvents: EventEnvelope[] = [
      mkEv(1, LifecycleEventType.MATCH_STARTED, {}),
      mkEv(2, 'HALF_STARTED', { halfNumber: 1 }, 0),
      mkEv(
        3,
        'RAID',
        { raidingTeamId: 'A', raiderId: 'a1', outcome: 'TACKLED', tacklerId: 'b1' },
        20,
      ),
      mkEv(
        4,
        'RAID',
        {
          raidingTeamId: 'B',
          raiderId: 'b1',
          outcome: 'SUCCESSFUL',
          defendersOutIds: ['a2', 'a3'],
        },
        40,
      ),
      mkEv(
        5,
        'RAID',
        {
          raidingTeamId: 'A',
          raiderId: 'a4',
          outcome: 'SUCCESSFUL',
          defendersOutIds: ['b1', 'b2', 'b3', 'b4'],
          bonus: true,
        },
        60,
      ),
      mkEv(
        6,
        'RAID',
        {
          raidingTeamId: 'A',
          raiderId: 'a4',
          outcome: 'SUCCESSFUL',
          defendersOutIds: ['b5', 'b6', 'b7'],
        },
        80,
      ),
      mkEv(7, 'HALF_ENDED', {}, 1200),
    ];
    assertAllEquivalences('Kabaddi Derived ALL_OUT+REVIVAL', kabaddiPack, kabSetup, kabEvents, 6);

    // Explicitly verify undoing seq 6 (which caused ALL_OUT) strips the +2 all-out bonus & restores B to 3 onMat
    const undoAt6 = [
      ...kabEvents.slice(0, 6),
      mkEv(8, LifecycleEventType.UNDO, { targetSeq: 6, reason: 'undo all out raid' }, 100),
    ];
    const undoneState = replayEvents(kabSetup, undoAt6, kabaddiPack);
    expect(undoneState.sportState.teamCounters.A.allOutsInflicted).toBe(0);
    expect(undoneState.sportState.onMatCount.B).toBe(3);
  });

  it('3. Property Fuzz: Basketball, Hockey, Volleyball S2, and Custom-Points maintain invariants under random UNDOs & snapshots', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            team: fc.constantFrom<'A' | 'B'>('A', 'B'),
            pts: fc.constantFrom<1 | 2 | 3>(1, 2, 3),
            doUndo: fc.boolean(),
          }),
          { minLength: 4, maxLength: 18 },
        ),
        steps => {
          // Basketball fuzz with random UNDOs
          const bbSetup = makeSetup('BASKETBALL', 'fiba_5v5', 'QUICK', 5);
          const bbLog: EventEnvelope[] = [
            mkEv(1, LifecycleEventType.MATCH_STARTED, {}),
            mkEv(2, 'PERIOD_STARTED', { periodNumber: 1, periodType: 'REGULAR' }, 0),
          ];
          let bbSt = replayEvents(bbSetup, bbLog, basketballPack);
          let seq = 3;
          for (const step of steps) {
            if (step.doUndo && bbLog.length > 3) {
              const cand = mkEv(
                seq,
                LifecycleEventType.UNDO,
                { count: 1, reason: 'fuzz' },
                seq * 10,
              );
              const chk = simulateAndValidateChain(bbSetup, bbLog, [cand], basketballPack);
              if (chk.valid) {
                bbLog.push(cand);
                seq++;
                bbSt = chk.state;
              }
            } else {
              const cand = mkEv(seq, 'POINTS', { teamId: step.team, points: step.pts }, seq * 10);
              const res = applySingleEvent(bbSt, cand, basketballPack, cand.recordedAt);
              if (res.validation.valid) {
                bbLog.push(cand);
                seq++;
                bbSt = res.nextState;
              }
            }
          }
          expect(projectMatch(bbSt, basketballPack).scoreboard.teams).toEqual(
            projectMatch(replayEvents(bbSetup, bbLog, basketballPack), basketballPack).scoreboard
              .teams,
          );

          // Hockey + Custom-Points + Volleyball S2 deterministic snapshot check
          for (const [pack, sport, variant, teamSize, evType, mkPayload] of [
            [
              hockeyPack,
              'HOCKEY',
              'field',
              6,
              'GOAL',
              (team: string) => ({ teamId: team, goalType: 'field' }),
            ] as const,
            [
              customPointsPack,
              'CUSTOM_POINTS',
              'kho_kho',
              9,
              'SCORE_ADDED',
              (team: string) => ({ teamId: team, pointTypeId: 'touch' }),
            ] as const,
            [
              volleyballPack,
              'VOLLEYBALL',
              'indoor_bo5',
              7,
              'POINT',
              (team: string) => ({ winnerTeamId: team }),
            ] as const,
          ]) {
            const spSetup = makeSetup(
              sport,
              variant,
              'QUICK',
              teamSize,
              sport === 'CUSTOM_POINTS'
                ? { periodsOrSets: 1 }
                : sport === 'VOLLEYBALL'
                  ? { trackRotation: false, liberoEnabled: false }
                  : {},
            );
            const evs: EventEnvelope[] = [mkEv(1, LifecycleEventType.MATCH_STARTED, {})];
            let sSeq = 2;
            if (sport === 'HOCKEY' || sport === 'CUSTOM_POINTS') {
              evs.push(mkEv(sSeq++, 'PERIOD_STARTED', { periodNumber: 1 }, 0));
            }
            let curr = replayEvents(spSetup, evs, pack as SportPack<any, any>);
            for (const step of steps.slice(0, 8)) {
              if (curr.status === 'COMPLETED') break;
              const cand = mkEv(sSeq, evType, mkPayload(step.team), sSeq * 10);
              const applied = applySingleEvent(
                curr,
                cand,
                pack as SportPack<any, any>,
                cand.recordedAt,
              );
              if (applied.validation.valid) {
                evs.push(cand);
                curr = applied.nextState;
                sSeq++;
              }
            }
            const mid = Math.max(1, Math.floor(evs.length / 2));
            const snapState = replayEvents(spSetup, evs.slice(0, mid), pack as SportPack<any, any>);
            const full = replayEvents(spSetup, evs, pack as SportPack<any, any>);
            const fromSnap = replayEvents(spSetup, evs, pack as SportPack<any, any>, {
              snapshot: { seq: evs[mid - 1]!.seq, state: snapState },
            });
            expect(fromSnap.sportState).toEqual(full.sportState);
          }
        },
      ),
      { numRuns: 20 },
    );
  });
});
