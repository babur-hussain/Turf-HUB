import { describe, expect, it } from 'vitest';
import {
  applySingleEvent,
  createInitialCoreState,
  defaultPackRegistry,
  EventEnvelope,
  HOCKEY_STAT_DEFINITIONS,
  hockeyPack,
  LifecycleEventType,
  MatchSetup,
  projectMatch,
  replayEvents,
  ScoringDepth,
} from '../src';

function ev(
  seq: number,
  type: string,
  payload: Record<string, unknown>,
  offsetSec = 0,
): EventEnvelope {
  return {
    eventId: `hk-${seq}`,
    seq,
    type,
    payload,
    recordedAt: new Date(Date.parse('2026-12-01T18:00:00.000Z') + offsetSec * 1000).toISOString(),
    actorUserId: 'scorer-1',
  };
}

describe('Hockey Pack Golden & Depth Tests', () => {
  const teams = [
    { teamId: 'H', name: 'Tigers', shortName: 'TIG' },
    { teamId: 'A', name: 'Lions', shortName: 'LIO' },
  ];
  const participants = [
    { participantId: 'h1', displayName: 'H1', teamId: 'H', isGuest: false },
    { participantId: 'h2', displayName: 'H2', teamId: 'H', isGuest: false },
    { participantId: 'h3', displayName: 'H3', teamId: 'H', isGuest: false, role: 'SUB' },
    { participantId: 'a1', displayName: 'A1', teamId: 'A', isGuest: false },
    { participantId: 'a2', displayName: 'A2', teamId: 'A', isGuest: false },
  ];

  function makeSetup(variant = 'field', depth: ScoringDepth = 'STANDARD'): MatchSetup {
    const resolved = defaultPackRegistry.resolveAndFreezeConfig('HOCKEY', variant, {}, depth);
    return {
      matchId: `hk-${variant}-${depth}`,
      sport: 'HOCKEY',
      variant,
      ruleset: {
        packId: 'HOCKEY',
        packVersion: resolved.pack.packVersion,
        config: resolved.config,
        depth,
      },
      scheduledAt: '2026-12-01T18:00:00.000Z',
      teams,
      participants,
    };
  }

  it('Golden Field Hockey: 4 quarters, PC/PS goals, Green 2m & Yellow 5m suspensions, 2nd Yellow=Red, and FIH 8s shootout', () => {
    const setup = makeSetup('field', 'DETAILED');
    let st = createInitialCoreState(setup, hockeyPack);
    st = applySingleEvent(st, ev(1, LifecycleEventType.MATCH_STARTED, {}), hockeyPack).nextState;

    // Q1
    st = applySingleEvent(
      st,
      ev(2, 'PERIOD_STARTED', { periodNumber: 1 }, 0),
      hockeyPack,
    ).nextState;
    st = applySingleEvent(
      st,
      ev(
        3,
        'SET_PIECE',
        { teamId: 'H', kind: 'PENALTY_CORNER', outcome: 'AWARDED', playerId: 'h1' },
        30,
      ),
      hockeyPack,
    ).nextState;
    st = applySingleEvent(
      st,
      ev(
        4,
        'GOAL',
        { teamId: 'H', scorerId: 'h1', assistId: 'h2', goalType: 'penalty_corner' },
        45,
      ),
      hockeyPack,
    ).nextState;
    st = applySingleEvent(
      st,
      ev(5, 'CARD', { teamId: 'A', participantId: 'a1', cardType: 'GREEN' }, 60),
      hockeyPack,
    ).nextState;
    expect(st.sportState.activeSuspensions.A).toHaveLength(1);
    expect(st.sportState.activeSuspensions.A![0]!.remainingMs).toBe(120000); // 2 mins

    // After 2m30s (at t=210s), Green suspension expires automatically on next active event!
    st = applySingleEvent(
      st,
      ev(6, 'GOAL', { teamId: 'A', scorerId: 'a2', goalType: 'penalty_stroke' }, 210),
      hockeyPack,
    ).nextState;
    expect(st.sportState.activeSuspensions.A).toHaveLength(0);

    // Yellow 5m on h2; ends Q1 paused so remaining time carries into Q2!
    st = applySingleEvent(
      st,
      ev(
        7,
        'CARD',
        { teamId: 'H', participantId: 'h2', cardType: 'YELLOW', suspensionMinutes: 5 },
        300,
      ),
      hockeyPack,
    ).nextState;
    st = applySingleEvent(st, ev(8, 'PERIOD_ENDED', {}, 900), hockeyPack).nextState;

    // Q2, Q3, Q4 (stays tied 1-1; 2nd Yellow on h2 -> Red permanent expulsion!)
    let seq = 9;
    st = applySingleEvent(
      st,
      ev(seq++, 'PERIOD_STARTED', { periodNumber: 2 }, 1000),
      hockeyPack,
    ).nextState;
    st = applySingleEvent(
      st,
      ev(seq++, 'CARD', { teamId: 'H', participantId: 'h2', cardType: 'YELLOW' }, 1050),
      hockeyPack,
    ).nextState;
    expect(st.sportState.sentOffIds).toContain('h2');
    st = applySingleEvent(st, ev(seq++, 'PERIOD_ENDED', {}, 1900), hockeyPack).nextState;

    st = applySingleEvent(
      st,
      ev(seq++, 'PERIOD_STARTED', { periodNumber: 3 }, 2000),
      hockeyPack,
    ).nextState;
    st = applySingleEvent(st, ev(seq++, 'PERIOD_ENDED', {}, 2900), hockeyPack).nextState;

    st = applySingleEvent(
      st,
      ev(seq++, 'PERIOD_STARTED', { periodNumber: 4 }, 3000),
      hockeyPack,
    ).nextState;
    st = applySingleEvent(st, ev(seq++, 'PERIOD_ENDED', {}, 3900), hockeyPack).nextState;

    expect(st.sportState.awaitingShootout).toBe(true);

    // FIH 8-second Shootout -> H leads 3-0 after R3 bottom (A only has 2 remaining, cannot catch 3 -> clinch!)
    st = applySingleEvent(
      st,
      ev(seq++, 'SHOOTOUT_STARTED', { firstTakerTeamId: 'H' }, 3950),
      hockeyPack,
    ).nextState;
    st = applySingleEvent(
      st,
      ev(seq++, 'SHOOTOUT_ATTEMPT', { teamId: 'H', takerId: 'h1', outcome: 'GOAL' }, 3960),
      hockeyPack,
    ).nextState;
    st = applySingleEvent(
      st,
      ev(seq++, 'SHOOTOUT_ATTEMPT', { teamId: 'A', takerId: 'a1', outcome: 'SAVED' }, 3970),
      hockeyPack,
    ).nextState;
    st = applySingleEvent(
      st,
      ev(seq++, 'SHOOTOUT_ATTEMPT', { teamId: 'H', takerId: 'h1', outcome: 'PS_GOAL' }, 3980),
      hockeyPack,
    ).nextState;
    st = applySingleEvent(
      st,
      ev(seq++, 'SHOOTOUT_ATTEMPT', { teamId: 'A', takerId: 'a2', outcome: 'MISSED' }, 3990),
      hockeyPack,
    ).nextState;
    st = applySingleEvent(
      st,
      ev(seq++, 'SHOOTOUT_ATTEMPT', { teamId: 'H', takerId: 'h1', outcome: 'GOAL' }, 4000),
      hockeyPack,
    ).nextState;
    st = applySingleEvent(
      st,
      ev(seq++, 'SHOOTOUT_ATTEMPT', { teamId: 'A', takerId: 'a1', outcome: 'SAVED' }, 4010),
      hockeyPack,
    ).nextState;

    expect(st.status).toBe('COMPLETED');
    expect(st.result?.winnerTeamId).toBe('H');
    expect(st.result?.method).toBe('SHOOTOUT');

    const proj = projectMatch(st, hockeyPack);
    const detKeys = HOCKEY_STAT_DEFINITIONS.filter(d => d.availableAtDepth.includes('DETAILED'))
      .map(d => d.key)
      .sort();
    expect(Object.keys(proj.participantStats.h1!.stats).sort()).toEqual(detKeys);
    expect(proj.participantStats.h1!.stats.penaltyCornerGoals).toBe(1);
    expect(proj.participantStats.h1!.stats.penaltyCornersWon).toBe(1);
  });

  it('Golden Indoor 5s: 1-minute green card & QUICK depth mode without player IDs', () => {
    const setupDet = makeSetup('indoor_5s', 'STANDARD');
    let st = createInitialCoreState(setupDet, hockeyPack);
    st = applySingleEvent(st, ev(1, LifecycleEventType.MATCH_STARTED, {}), hockeyPack).nextState;
    st = applySingleEvent(
      st,
      ev(2, 'PERIOD_STARTED', { periodNumber: 1 }, 0),
      hockeyPack,
    ).nextState;
    st = applySingleEvent(
      st,
      ev(3, 'CARD', { teamId: 'H', participantId: 'h1', cardType: 'GREEN' }, 10),
      hockeyPack,
    ).nextState;
    expect(st.sportState.activeSuspensions.H![0]!.remainingMs).toBe(60000); // 1 min in indoor_5s!

    const setupQuick = makeSetup('indoor_5s', 'QUICK');
    const q = replayEvents(
      setupQuick,
      [
        ev(1, LifecycleEventType.MATCH_STARTED, {}),
        ev(2, 'PERIOD_STARTED', { periodNumber: 1 }, 0),
        ev(3, 'GOAL', { teamId: 'H' }, 20),
        ev(4, 'PERIOD_ENDED', {}, 900),
        ev(5, 'PERIOD_STARTED', { periodNumber: 2 }, 1000),
        ev(6, 'PERIOD_ENDED', {}, 1900),
      ],
      hockeyPack,
    );
    expect(q.status).toBe('COMPLETED');
    expect(q.result?.winnerTeamId).toBe('H');
    expect(Object.keys(projectMatch(q, hockeyPack).participantStats)).toHaveLength(0);
  });
});
