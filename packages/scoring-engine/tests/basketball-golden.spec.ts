import { describe, expect, it } from 'vitest';
import {
  applySingleEvent,
  BASKETBALL_STAT_DEFINITIONS,
  basketballPack,
  createInitialCoreState,
  defaultPackRegistry,
  EventEnvelope,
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
    eventId: `bb-${seq}`,
    seq,
    type,
    payload,
    recordedAt: new Date(Date.parse('2026-12-01T14:00:00.000Z') + offsetSec * 1000).toISOString(),
    actorUserId: 'scorer-1',
  };
}

describe('Basketball Pack Golden & Depth Tests', () => {
  const teams = [
    { teamId: 'HOME', name: 'Hoops Home', shortName: 'HOM' },
    { teamId: 'AWAY', name: 'Court Away', shortName: 'AWY' },
  ];
  const participants = [
    { participantId: 'h1', displayName: 'H1', teamId: 'HOME', isGuest: false },
    { participantId: 'h2', displayName: 'H2', teamId: 'HOME', isGuest: false },
    { participantId: 'h3', displayName: 'H3', teamId: 'HOME', isGuest: false },
    { participantId: 'h4', displayName: 'H4', teamId: 'HOME', isGuest: false },
    { participantId: 'h5', displayName: 'H5', teamId: 'HOME', isGuest: false },
    { participantId: 'h6', displayName: 'H6', teamId: 'HOME', isGuest: false, role: 'SUB' },
    { participantId: 'a1', displayName: 'A1', teamId: 'AWAY', isGuest: false },
    { participantId: 'a2', displayName: 'A2', teamId: 'AWAY', isGuest: false },
    { participantId: 'a3', displayName: 'A3', teamId: 'AWAY', isGuest: false },
    { participantId: 'a4', displayName: 'A4', teamId: 'AWAY', isGuest: false },
    { participantId: 'a5', displayName: 'A5', teamId: 'AWAY', isGuest: false },
  ];

  function makeSetup(
    variant: string,
    depth: ScoringDepth = 'STANDARD',
    overrides: Record<string, unknown> = {},
  ): MatchSetup {
    const resolved = defaultPackRegistry.resolveAndFreezeConfig(
      'BASKETBALL',
      variant,
      overrides,
      depth,
    );
    return {
      matchId: `bb-${variant}-${depth}`,
      sport: 'BASKETBALL',
      variant,
      ruleset: {
        packId: 'BASKETBALL',
        packVersion: resolved.pack.packVersion,
        config: resolved.config,
        depth,
      },
      scheduledAt: '2026-12-01T14:00:00.000Z',
      teams,
      participants,
    };
  }

  it('Golden 5v5: 4 quarters, offensive vs personal team fouls, 5-foul bonus, 5-foul & T+U DQ, and OT carrying Q4 fouls', () => {
    const setup = makeSetup('fiba_5v5', 'DETAILED');
    let st = createInitialCoreState(setup, basketballPack);
    st = applySingleEvent(
      st,
      ev(1, LifecycleEventType.MATCH_STARTED, {}),
      basketballPack,
    ).nextState;

    // Q1..Q3 quiet play
    let seq = 2;
    for (const q of [1, 2, 3]) {
      st = applySingleEvent(
        st,
        ev(seq++, 'PERIOD_STARTED', { periodNumber: q, periodType: 'REGULAR' }, q * 100),
        basketballPack,
      ).nextState;
      st = applySingleEvent(
        st,
        ev(
          seq++,
          'POINTS',
          { teamId: 'HOME', points: 3, shotType: 'THREE', playerId: 'h1', assistId: 'h2' },
          q * 100 + 10,
        ),
        basketballPack,
      ).nextState;
      st = applySingleEvent(
        st,
        ev(
          seq++,
          'POINTS',
          { teamId: 'AWAY', points: 2, shotType: 'TWO', playerId: 'a1' },
          q * 100 + 20,
        ),
        basketballPack,
      ).nextState;
      st = applySingleEvent(
        st,
        ev(
          seq++,
          'POINTS',
          { teamId: 'AWAY', points: 1, shotType: 'FT', playerId: 'a1' },
          q * 100 + 30,
        ),
        basketballPack,
      ).nextState;
      st = applySingleEvent(
        st,
        ev(seq++, 'PERIOD_ENDED', {}, q * 100 + 90),
        basketballPack,
      ).nextState;
    }

    // Q4 starts tied 9-9!
    st = applySingleEvent(
      st,
      ev(seq++, 'PERIOD_STARTED', { periodNumber: 4, periodType: 'REGULAR' }, 400),
      basketballPack,
    ).nextState;

    // 4 personal fouls on AWAY + 1 offensive foul (should NOT trigger 5th team foul bonus!)
    st = applySingleEvent(
      st,
      ev(seq++, 'FOUL', { teamId: 'AWAY', playerId: 'a1', foulType: 'PERSONAL' }, 410),
      basketballPack,
    ).nextState;
    st = applySingleEvent(
      st,
      ev(seq++, 'FOUL', { teamId: 'AWAY', playerId: 'a1', foulType: 'PERSONAL' }, 412),
      basketballPack,
    ).nextState;
    st = applySingleEvent(
      st,
      ev(seq++, 'FOUL', { teamId: 'AWAY', playerId: 'a1', foulType: 'PERSONAL' }, 414),
      basketballPack,
    ).nextState;
    st = applySingleEvent(
      st,
      ev(seq++, 'FOUL', { teamId: 'AWAY', playerId: 'a1', foulType: 'PERSONAL' }, 416),
      basketballPack,
    ).nextState;
    st = applySingleEvent(
      st,
      ev(seq++, 'FOUL', { teamId: 'AWAY', playerId: 'a1', foulType: 'OFFENSIVE' }, 418),
      basketballPack,
    ).nextState;

    // a1 now has 5 personal fouls -> fouled out! Team fouls for AWAY in Q4 should still be 4 (bonus=false)
    let proj = projectMatch(st, basketballPack);
    expect((proj.scoreboard.liveDetails.teamBonusStatus as any).AWAY.fouls).toBe(4);
    expect((proj.scoreboard.liveDetails.teamBonusStatus as any).AWAY.inBonus).toBe(false);
    expect(proj.participantStats.a1!.stats.fouledOut).toBe(true);

    // Attempt to act with fouled-out a1 -> rejected!
    const fouledOutAttempt = applySingleEvent(
      st,
      ev(seq, 'POINTS', { teamId: 'AWAY', points: 2, playerId: 'a1' }, 420),
      basketballPack,
    );
    expect(fouledOutAttempt.validation.valid).toBe(false);

    // 1 TECHNICAL + 1 UNSPORTSMANLIKE on h3 -> DQ! Team HOME fouls hit 2
    st = applySingleEvent(
      st,
      ev(seq++, 'FOUL', { teamId: 'HOME', playerId: 'h3', foulType: 'TECHNICAL' }, 421),
      basketballPack,
    ).nextState;
    st = applySingleEvent(
      st,
      ev(seq++, 'FOUL', { teamId: 'HOME', playerId: 'h3', foulType: 'UNSPORTSMANLIKE' }, 422),
      basketballPack,
    ).nextState;
    proj = projectMatch(st, basketballPack);
    expect(proj.participantStats.h3!.stats.fouledOut).toBe(true);
    expect(proj.scoreboard.liveDetails.disqualifiedIds as string[]).toContain('h3');

    // AWAY 5th defensive/personal foul -> triggers Q4 BONUS
    st = applySingleEvent(
      st,
      ev(seq++, 'FOUL', { teamId: 'AWAY', playerId: 'a2', foulType: 'PERSONAL' }, 425),
      basketballPack,
    ).nextState;
    proj = projectMatch(st, basketballPack);
    expect((proj.scoreboard.liveDetails.teamBonusStatus as any).AWAY.inBonus).toBe(true);

    // Secondary stats at DETAILED
    st = applySingleEvent(
      st,
      ev(seq++, 'STAT_EVENT', { teamId: 'HOME', playerId: 'h2', statType: 'REBOUND' }, 430),
      basketballPack,
    ).nextState;
    st = applySingleEvent(
      st,
      ev(seq++, 'STAT_EVENT', { teamId: 'HOME', playerId: 'h1', statType: 'STEAL' }, 431),
      basketballPack,
    ).nextState;

    // Q4 ends tied 9-9 -> awaitingOvertime!
    st = applySingleEvent(st, ev(seq++, 'PERIOD_ENDED', {}, 500), basketballPack).nextState;
    proj = projectMatch(st, basketballPack);
    expect(st.status).toBe('LIVE');
    expect(proj.scoreboard.liveDetails.awaitingOvertime).toBe(true);

    // Start OT -> Q4 team fouls carry over (AWAY already at 5 fouls = BONUS immediately in OT!)
    st = applySingleEvent(
      st,
      ev(seq++, 'PERIOD_STARTED', { periodNumber: 5, periodType: 'OVERTIME' }, 520),
      basketballPack,
    ).nextState;
    proj = projectMatch(st, basketballPack);
    expect((proj.scoreboard.liveDetails.teamBonusStatus as any).AWAY.fouls).toBe(5);
    expect((proj.scoreboard.liveDetails.teamBonusStatus as any).AWAY.inBonus).toBe(true);

    // HOME scores 2 pts in OT and OT ends -> HOME wins 11-9!
    st = applySingleEvent(
      st,
      ev(seq++, 'POINTS', { teamId: 'HOME', points: 2, shotType: 'TWO', playerId: 'h1' }, 530),
      basketballPack,
    ).nextState;
    st = applySingleEvent(st, ev(seq++, 'PERIOD_ENDED', {}, 820), basketballPack).nextState;

    expect(st.status).toBe('COMPLETED');
    expect(st.result?.winnerTeamId).toBe('HOME');
    expect(st.result?.margin).toBe(2);
    expect(st.result?.method).toBe('OVERTIME');

    const finalProj = projectMatch(st, basketballPack);
    const detKeys = BASKETBALL_STAT_DEFINITIONS.filter(d => d.availableAtDepth.includes('DETAILED'))
      .map(d => d.key)
      .sort();
    expect(Object.keys(finalProj.participantStats.h1!.stats).sort()).toEqual(detKeys);
    expect(finalProj.participantStats.h2!.stats.assists).toBe(3);
    expect(finalProj.participantStats.h2!.stats.rebounds).toBe(1);
    expect(finalProj.participantStats.h1!.stats.steals).toBe(1);
  });

  it('Golden 3x3: validates 1/2 pt values, rejects 3pt, team foul bonus 7 & penalty2 at 10, instant win at 21', () => {
    const setup = makeSetup('fiba_3x3', 'STANDARD');
    let st = createInitialCoreState(setup, basketballPack);
    st = applySingleEvent(
      st,
      ev(1, LifecycleEventType.MATCH_STARTED, {}),
      basketballPack,
    ).nextState;
    st = applySingleEvent(
      st,
      ev(2, 'PERIOD_STARTED', { periodNumber: 1, periodType: 'REGULAR' }),
      basketballPack,
    ).nextState;

    // 3pt invalid in FIBA 3x3!
    const bad3 = applySingleEvent(
      st,
      ev(3, 'POINTS', { teamId: 'HOME', points: 3, shotType: 'THREE' }),
      basketballPack,
    );
    expect(bad3.validation.valid).toBe(false);

    // 10 team fouls on AWAY -> bonus at 7, penalty2 at 10
    let seq = 3;
    for (let i = 1; i <= 10; i++) {
      st = applySingleEvent(
        st,
        ev(seq++, 'FOUL', { teamId: 'AWAY', playerId: 'a1', foulType: 'PERSONAL' }, i * 5),
        basketballPack,
      ).nextState;
    }
    const proj = projectMatch(st, basketballPack);
    expect((proj.scoreboard.liveDetails.teamBonusStatus as any).AWAY.inBonus).toBe(true);
    expect((proj.scoreboard.liveDetails.teamBonusStatus as any).AWAY.inPenalty2).toBe(true);

    // Score 10 x BEYOND_ARC (20 pts) + 1 INSIDE_ARC (21 pts) -> immediate match win!
    for (let i = 0; i < 10; i++) {
      st = applySingleEvent(
        st,
        ev(
          seq++,
          'POINTS',
          { teamId: 'HOME', points: 2, shotType: 'BEYOND_ARC', playerId: 'h1' },
          100 + i,
        ),
        basketballPack,
      ).nextState;
    }
    expect(st.status).toBe('LIVE');
    st = applySingleEvent(
      st,
      ev(
        seq++,
        'POINTS',
        { teamId: 'HOME', points: 1, shotType: 'INSIDE_ARC', playerId: 'h1' },
        115,
      ),
      basketballPack,
    ).nextState;
    expect(st.status).toBe('COMPLETED');
    expect(st.result?.winnerTeamId).toBe('HOME');
    expect(st.result?.method).toBe('TARGET_SCORE');
    expect(projectMatch(st, basketballPack).participantStats.h1!.stats.points).toBe(21);
  });

  it('Golden 3x3 Overtime: untimed OT ends immediately when a team scores +2 points above OT start', () => {
    const setup = makeSetup('fiba_3x3', 'QUICK');
    const st = replayEvents(
      setup,
      [
        ev(1, LifecycleEventType.MATCH_STARTED, {}),
        ev(2, 'PERIOD_STARTED', { periodNumber: 1, periodType: 'REGULAR' }),
        ev(3, 'POINTS', { teamId: 'HOME', points: 2 }, 10),
        ev(4, 'POINTS', { teamId: 'AWAY', points: 2 }, 20),
        ev(5, 'PERIOD_ENDED', {}, 600),
        ev(6, 'PERIOD_STARTED', { periodNumber: 2, periodType: 'OVERTIME' }, 620),
        ev(7, 'POINTS', { teamId: 'AWAY', points: 1 }, 630), // 3-2, +1 only
        ev(8, 'POINTS', { teamId: 'HOME', points: 1 }, 640), // 3-3, +1
        ev(9, 'POINTS', { teamId: 'AWAY', points: 1 }, 650), // 4-3, AWAY gained +2 since OT start (2 -> 4)!
      ],
      basketballPack,
    );

    expect(st.status).toBe('COMPLETED');
    expect(st.result?.winnerTeamId).toBe('AWAY');
    expect(st.result?.method).toBe('OVERTIME');
    const proj = projectMatch(st, basketballPack);
    expect(Object.keys(proj.participantStats)).toHaveLength(0);
  });
});
