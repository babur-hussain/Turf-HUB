import { describe, it, expect } from 'vitest';
import {
  cricketPack,
  CricketConfig,
  CricketConfigSchema,
  EventEnvelope,
  MatchSetup,
  projectMatch,
  replayEvents,
  applySingleEvent,
  createInitialCoreState,
  ScoringErrorCode,
} from '../src';

function makeCricketSetup(overrides: Partial<CricketConfig> = {}): MatchSetup<CricketConfig> {
  const cfg = CricketConfigSchema.parse({
    oversPerInnings: 2,
    playersPerSide: 4,
    ballsPerOver: 6,
    ...overrides,
  });
  return {
    matchId: 'cricket-golden',
    sport: 'CRICKET',
    variant: 'box_cricket',
    ruleset: { packId: 'CRICKET', packVersion: '1.0.0', config: cfg },
    teams: [
      { teamId: 'A', name: 'Royal Strikers', shortName: 'RST' },
      { teamId: 'B', name: 'Metro Royals', shortName: 'MRY' },
    ],
    participants: [
      { participantId: 'a1', displayName: 'Aarav', teamId: 'A' },
      { participantId: 'a2', displayName: 'Vivaan', teamId: 'A' },
      { participantId: 'a3', displayName: 'Aditya', teamId: 'A' },
      { participantId: 'a4', displayName: 'Kabir', teamId: 'A' },
      { participantId: 'b1', displayName: 'Rohan', teamId: 'B' },
      { participantId: 'b2', displayName: 'Arjun', teamId: 'B' },
      { participantId: 'b3', displayName: 'Dev', teamId: 'B' },
      { participantId: 'b4', displayName: 'Siddharth', teamId: 'B' },
    ],
    scheduledAt: '2026-12-01T18:00:00.000Z',
  };
}

function ev(seq: number, type: string, payload: Record<string, unknown>): EventEnvelope {
  return {
    seq,
    eventId: `ev-${seq}`,
    type,
    payload,
    recordedAt: `2026-12-01T18:00:${String(seq).padStart(2, '0')}.000Z`,
  };
}

describe('Cricket Pack: Official MCC Laws & Box Cricket Golden Fixtures', () => {
  it('Golden Match 1: Strike rotation across bat runs, wide+runs, wide+stumping, noball+byes, free hit carry-over, and runout on free hit', () => {
    const setup = makeCricketSetup({
      oversPerInnings: 2,
      playersPerSide: 4,
      lastManStanding: false,
    });
    const events: EventEnvelope[] = [
      ev(1, 'MATCH_STARTED', {}),
      ev(2, 'INNINGS_STARTED', {
        battingTeamId: 'A',
        bowlingTeamId: 'B',
        strikerId: 'a1',
        nonStrikerId: 'a2',
        bowlerId: 'b1',
      }),
      // Ball 0.1: 1 run off bat -> swaps strike (a2 now striker)
      ev(3, 'BALL', { runsOffBat: 1 }),
      // Ball 0.2 (extra): Wide + 1 completed run -> 2 wides, swaps strike (a1 now striker), legal balls still 1!
      ev(4, 'BALL', { runsOffBat: 0, extras: { type: 'wide', runs: 1 } }),
      // Ball 0.2 (extra): Wide + Stumping! -> a1 stumped, b1 gets wicket, wide extra (+1), pendingBatterSlot STRIKER
      ev(5, 'BALL', {
        runsOffBat: 0,
        extras: { type: 'wide', runs: 0 },
        wicket: { type: 'stumped' },
      }),
      ev(6, 'BATTER_SELECTED', { batterId: 'a3' }),
      // Ball 0.2 (extra): No-ball + 1 bye -> 1 NB + 1 Bye, strike swaps (a2 now striker), FREE HIT active!
      ev(7, 'BALL', { runsOffBat: 0, extras: { type: 'noball', subType: 'bye', runs: 1 } }),
      // Ball 0.2 (extra): Wide on Free Hit -> +1 wide, Free Hit CARRIES OVER, striker remains a2!
      ev(8, 'BALL', { runsOffBat: 0, extras: { type: 'wide', runs: 0 } }),
      // Ball 0.2 (legal): On Free Hit, 1 run + Run Out of non-striker a3 (batters completed 1 run before out)!
      // Original: a2 (striker), a3 (non-striker). After 1 run: a2 is at non-striker, a3 run out heading to striker's end -> non-striker a2 vacated?
      // Let's trace: outId='a3' (non-striker), oddPhysicalRuns=true => survivor a2 ended at NON_STRIKER, vacant slot STRIKER
      ev(9, 'BALL', {
        runsOffBat: 1,
        wicket: { type: 'runout', batterOutId: 'a3', fielderId: 'b2' },
      }),
      ev(10, 'BATTER_SELECTED', { batterId: 'a4' }), // a4 enters at STRIKER, a2 is NON_STRIKER
      // Ball 0.3..0.6: 4 dots by b1 -> legalBalls = 6, over completes -> strike swaps (a2 striker, a4 non-striker)
      ev(11, 'BALL', { runsOffBat: 0 }),
      ev(12, 'BALL', { runsOffBat: 0 }),
      ev(13, 'BALL', { runsOffBat: 0 }),
      ev(14, 'BALL', { runsOffBat: 0 }),
    ];

    const state = replayEvents(setup, events, cricketPack);
    const proj = projectMatch(state, cricketPack);
    const inn1 = proj.scorecard.sections[0] as any;

    expect(inn1.overs).toBe('1.0');
    expect(inn1.wickets).toBe(2); // a1 stumped, a3 run out
    // Runs: 1 (bat) + 2 (wd+1) + 1 (wd) + 2 (nb+bye) + 1 (wd) + 1 (bat) = 8
    expect(inn1.runs).toBe(8);
    expect(inn1.extras).toEqual({
      wides: 4,
      noBalls: 1,
      byes: 1,
      legByes: 0,
      penalty: 0,
      total: 6,
    });
    // Bowler b1 figures: 1.0 overs, 0 maidens, 1 wicket (stumped only, NOT runout!), runs = 8 - 1 (bye not credited to bowler) = 7!
    const b1 = inn1.bowlers.find((b: any) => b.participantId === 'b1');
    expect(b1.overs).toBe('1.0');
    expect(b1.wickets).toBe(1);
    expect(b1.runsConceded).toBe(7);
    expect(b1.economy).toBe(7);
    expect(proj.scoreboard.liveDetails.freeHitPending).toBe(false);
    // After over 1 swaps ends, a2 (was non-striker) becomes striker!
    expect(proj.scoreboard.liveDetails.strikerId).toBe('a2');
  });

  it('Golden Match 2: Rejects caught/bowled/lbw on Free Hit and consecutive overs by same bowler', () => {
    const setup = makeCricketSetup({ maxOversPerBowler: 1 });
    let state = createInitialCoreState(setup, cricketPack);
    const seqEvents = [
      ev(1, 'MATCH_STARTED', {}),
      ev(2, 'INNINGS_STARTED', {
        battingTeamId: 'A',
        bowlingTeamId: 'B',
        strikerId: 'a1',
        nonStrikerId: 'a2',
        bowlerId: 'b1',
      }),
      ev(3, 'BALL', { runsOffBat: 0, extras: { type: 'noball', runs: 0 } }), // triggers free hit
    ];
    for (const e of seqEvents) {
      state = applySingleEvent(state, e, cricketPack).nextState;
    }

    // Attempt caught on free hit -> rejected!
    const badFreeHit = applySingleEvent(
      state,
      ev(4, 'BALL', { runsOffBat: 0, wicket: { type: 'caught' } }),
      cricketPack,
    );
    expect(badFreeHit.validation.valid).toBe(false);
    if (!badFreeHit.validation.valid) {
      expect(badFreeHit.validation.code).toBe(ScoringErrorCode.RULE_VIOLATION);
    }

    // Complete over 1 legally (6 balls)
    for (let i = 0; i < 6; i++) {
      state = applySingleEvent(state, ev(4 + i, 'BALL', { runsOffBat: 0 }), cricketPack).nextState;
    }

    // b1 cannot bowl over 2 (consecutive over + maxOversPerBowler=1)
    const badBowler = applySingleEvent(
      state,
      ev(10, 'BOWLER_SELECTED', { bowlerId: 'b1' }),
      cricketPack,
    );
    expect(badBowler.validation.valid).toBe(false);
  });

  it('Golden Match 3: Last ball of over wicket + Retired hurt & return + Maiden over calculation', () => {
    const setup = makeCricketSetup({ oversPerInnings: 2, playersPerSide: 4 });
    const events: EventEnvelope[] = [
      ev(1, 'MATCH_STARTED', {}),
      ev(2, 'INNINGS_STARTED', {
        battingTeamId: 'A',
        bowlingTeamId: 'B',
        strikerId: 'a1',
        nonStrikerId: 'a2',
        bowlerId: 'b1',
      }),
      // a1 hits 4 legbyes (maiden over for b1 because leg-byes don't count against bowler!), swaps NOT on boundary 4
      ev(3, 'BALL', { runsOffBat: 0, extras: { type: 'legbye', runs: 4 }, boundary: true }),
      // a1 retires hurt on ball 2
      ev(4, 'RETIRED_HURT', { batterId: 'a1', reason: 'Cramp' }),
      ev(5, 'BATTER_SELECTED', { batterId: 'a3' }),
      // Balls 2..5 dot
      ev(6, 'BALL', { runsOffBat: 0 }),
      ev(7, 'BALL', { runsOffBat: 0 }),
      ev(8, 'BALL', { runsOffBat: 0 }),
      ev(9, 'BALL', { runsOffBat: 0 }),
      // Ball 6: a3 caught by b2! -> Wicket on last ball of over
      ev(10, 'BALL', { runsOffBat: 0, wicket: { type: 'caught', fielderId: 'b2' } }),
      // Retired hurt a1 returns to batting!
      ev(11, 'BATTER_SELECTED', { batterId: 'a1' }),
      // Bowler b2 selected for over 2
      ev(12, 'BOWLER_SELECTED', { bowlerId: 'b2' }),
    ];

    const state = replayEvents(setup, events, cricketPack);
    const proj = projectMatch(state, cricketPack);
    const inn1 = proj.scorecard.sections[0] as any;
    const b1 = inn1.bowlers.find((b: any) => b.participantId === 'b1');

    // Leg-bye 4 did not spoil b1's maiden!
    expect(b1.maidens).toBe(1);
    expect(b1.runsConceded).toBe(0);
    expect(b1.wickets).toBe(1);
    // Because ball 6 was a wicket at striker end (a3), a1 replaced a3 at striker end, then over-end swapped ends so a2 faces ball 1 of over 2!
    expect(proj.scoreboard.liveDetails.strikerId).toBe('a2');
    expect(proj.scoreboard.liveDetails.nonStrikerId).toBe('a1');
  });

  it('Golden Match 4: Box Cricket Minus-Runs on Wicket, Retire-at-X, & Last-Man-Standing', () => {
    const setup = makeCricketSetup({
      oversPerInnings: 2,
      playersPerSide: 3,
      lastManStanding: true,
      retireAtRuns: 12,
      wicketPenaltyRuns: 5,
      allowNegativeTeamScore: false,
    });
    const events: EventEnvelope[] = [
      ev(1, 'MATCH_STARTED', {}),
      ev(2, 'INNINGS_STARTED', {
        battingTeamId: 'A',
        bowlingTeamId: 'B',
        strikerId: 'a1',
        nonStrikerId: 'a2',
        bowlerId: 'b1',
      }),
      // Ball 1: a1 hits 6, Ball 2: a1 hits 6 -> reaches 12 runs -> auto RETIRED_HURT!
      ev(3, 'BALL', { runsOffBat: 6 }),
      ev(4, 'BALL', { runsOffBat: 6 }),
      ev(5, 'BATTER_SELECTED', { batterId: 'a3' }),
      // Ball 3: a3 bowled (-5 penalty! Team goes 12 -> 7). Now wickets=1 (with 3 players, 2nd wicket activates LMS if 1 left, wait: a1 is RETIRED_HURT not OUT; let's have a1 return then a2 bowled!)
      ev(6, 'BALL', { runsOffBat: 0, wicket: { type: 'bowled' } }), // wickets = 1, score 12 - 5 = 7
      ev(7, 'BATTER_SELECTED', { batterId: 'a1' }), // a1 returns as striker
      // Ball 4: a1 bowled (-5 penalty! score 7 -> 2), wickets = 2 === playersPerSide - 1 -> LAST MAN STANDING!
      ev(8, 'BALL', { runsOffBat: 0, wicket: { type: 'bowled' } }),
      // Ball 5: Last man a2 bats ALONE and hits 1 run -> stays on strike in Last Man mode!
      ev(9, 'BALL', { runsOffBat: 1 }), // score 3
      // Ball 6: Last man a2 hits 4 -> ends over 1, a2 STILL striker!
      ev(10, 'BALL', { runsOffBat: 4 }), // score 7
    ];

    const state = replayEvents(setup, events, cricketPack);
    const proj = projectMatch(state, cricketPack);
    const inn1 = proj.scorecard.sections[0] as any;
    expect(inn1.runs).toBe(7);
    expect(inn1.wickets).toBe(2);
    expect(state.sportState.innings[0]!.lastManModeActive).toBe(true);
    expect(proj.scoreboard.liveDetails.strikerId).toBe('a2');
    expect(proj.scoreboard.liveDetails.nonStrikerId).toBeNull();
  });

  it('Golden Match 5: Tie + Super Over deciding the match cleanly', () => {
    const setup = makeCricketSetup({
      oversPerInnings: 1,
      playersPerSide: 4,
      superOverEnabled: true,
    });
    const events: EventEnvelope[] = [
      ev(1, 'MATCH_STARTED', {}),
      // Innings 1: Team A scores 10 in 1 over
      ev(2, 'INNINGS_STARTED', {
        battingTeamId: 'A',
        bowlingTeamId: 'B',
        strikerId: 'a1',
        nonStrikerId: 'a2',
        bowlerId: 'b1',
      }),
      ev(3, 'BALL', { runsOffBat: 4 }),
      ev(4, 'BALL', { runsOffBat: 6 }),
      ev(5, 'BALL', { runsOffBat: 0 }),
      ev(6, 'BALL', { runsOffBat: 0 }),
      ev(7, 'BALL', { runsOffBat: 0 }),
      ev(8, 'BALL', { runsOffBat: 0 }),
      // Innings 2: Team B also scores 10 in 1 over -> TIE -> awaitingSuperOver = true
      ev(9, 'INNINGS_STARTED', {
        battingTeamId: 'B',
        bowlingTeamId: 'A',
        strikerId: 'b1',
        nonStrikerId: 'b2',
        bowlerId: 'a1',
      }),
      ev(10, 'BALL', { runsOffBat: 4 }),
      ev(11, 'BALL', { runsOffBat: 4 }),
      ev(12, 'BALL', { runsOffBat: 2 }),
      ev(13, 'BALL', { runsOffBat: 0 }),
      ev(14, 'BALL', { runsOffBat: 0 }),
      ev(15, 'BALL', { runsOffBat: 0 }),
      // Super Over starts: B bats first, scores 12 in 6 balls
      ev(16, 'SUPER_OVER_STARTED', {
        battingFirstTeamId: 'B',
        strikerId: 'b1',
        nonStrikerId: 'b2',
        bowlerId: 'a1',
      }),
      ev(17, 'BALL', { runsOffBat: 6 }),
      ev(18, 'BALL', { runsOffBat: 6 }),
      ev(19, 'BALL', { runsOffBat: 0 }),
      ev(20, 'BALL', { runsOffBat: 0 }),
      ev(21, 'BALL', { runsOffBat: 0 }),
      ev(22, 'BALL', { runsOffBat: 0 }),
      // Super Over 2nd innings: Team A chases 13, loses 2 wickets -> Super Over innings ends at 6 -> B wins!
      ev(23, 'INNINGS_STARTED', {
        battingTeamId: 'A',
        bowlingTeamId: 'B',
        isSuperOver: true,
        strikerId: 'a1',
        nonStrikerId: 'a2',
        bowlerId: 'b1',
      }),
      ev(24, 'BALL', { runsOffBat: 6 }),
      ev(25, 'BALL', { runsOffBat: 0, wicket: { type: 'bowled' } }),
      ev(26, 'BATTER_SELECTED', { batterId: 'a3' }),
      ev(27, 'BALL', { runsOffBat: 0, wicket: { type: 'caught' } }), // 2nd wicket in Super Over => ALL OUT!
    ];

    const state = replayEvents(setup, events, cricketPack);
    expect(state.status).toBe('COMPLETED');
    expect(state.result?.status).toBe('WIN');
    expect(state.result?.winnerTeamId).toBe('B');
    expect(state.result?.method).toBe('SUPER_OVER');
  });

  it('Golden Match 6: Chase finishing on the very last ball of the innings with exact balls-left & wickets-left margin', () => {
    const setup = makeCricketSetup({ oversPerInnings: 1, playersPerSide: 4 });
    const events: EventEnvelope[] = [
      ev(1, 'MATCH_STARTED', {}),
      // Innings 1: Team A scores 11
      ev(2, 'INNINGS_STARTED', {
        battingTeamId: 'A',
        bowlingTeamId: 'B',
        strikerId: 'a1',
        nonStrikerId: 'a2',
        bowlerId: 'b1',
      }),
      ev(3, 'BALL', { runsOffBat: 6 }),
      ev(4, 'BALL', { runsOffBat: 4 }),
      ev(5, 'BALL', { runsOffBat: 1 }),
      ev(6, 'BALL', { runsOffBat: 0 }),
      ev(7, 'BALL', { runsOffBat: 0 }),
      ev(8, 'BALL', { runsOffBat: 0 }),
      // Innings 2: Team B chases target 12. Ball 1..5 score 6 (1+1+4=6, 2 dots), Ball 6 hits 6 => 12!
      ev(9, 'INNINGS_STARTED', {
        battingTeamId: 'B',
        bowlingTeamId: 'A',
        strikerId: 'b1',
        nonStrikerId: 'b2',
        bowlerId: 'a1',
      }),
      ev(10, 'BALL', { runsOffBat: 1 }),
      ev(11, 'BALL', { runsOffBat: 1 }),
      ev(12, 'BALL', { runsOffBat: 4 }),
      ev(13, 'BALL', { runsOffBat: 0 }),
      ev(14, 'BALL', { runsOffBat: 0 }),
      ev(15, 'BALL', { runsOffBat: 6 }), // Ball 6 wins with 3 wickets & 0 balls remaining!
    ];

    const state = replayEvents(setup, events, cricketPack);
    expect(state.status).toBe('COMPLETED');
    expect(state.result?.status).toBe('WIN');
    expect(state.result?.winnerTeamId).toBe('B');
    expect(state.result?.margin).toBe(3); // playersPerSide - 1 = 3 wickets left
    expect(state.result?.marginUnit).toBe('wickets');
    expect(state.result?.summary.params).toEqual({
      winnerTeamId: 'B',
      wickets: 3,
      ballsRemaining: 0,
    });
  });
});
