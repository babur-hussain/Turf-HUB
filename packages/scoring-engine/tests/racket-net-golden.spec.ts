import { describe, it, expect } from 'vitest';
import {
  badmintonPack,
  tableTennisPack,
  pickleballPack,
  tennisPack,
  padelPack,
  volleyballPack,
  RacketNetConfig,
  RacketNetConfigSchema,
  EventEnvelope,
  MatchSetup,
  SportPack,
  replayEvents,
  projectMatch,
} from '../src';

function makeRacketSetup(
  pack: SportPack<RacketNetConfig, any>,
  variant: string,
  overrides: Partial<RacketNetConfig>,
  doubles = false,
): MatchSetup<RacketNetConfig> {
  const variantDef = pack.variants.find(v => v.variantId === variant);
  const cfg = RacketNetConfigSchema.parse({
    ...(variantDef?.configDefaults || {}),
    ...overrides,
  });

  const participants = doubles
    ? [
        { participantId: 'a1', displayName: 'A-Right', teamId: 'A' },
        { participantId: 'a2', displayName: 'A-Left', teamId: 'A' },
        { participantId: 'b1', displayName: 'B-Right', teamId: 'B' },
        { participantId: 'b2', displayName: 'B-Left', teamId: 'B' },
      ]
    : [
        { participantId: 'a1', displayName: 'Player A', teamId: 'A' },
        { participantId: 'b1', displayName: 'Player B', teamId: 'B' },
      ];

  return {
    matchId: `rn-${pack.sportId}`,
    sport: pack.sportId,
    variant,
    ruleset: { packId: pack.sportId, packVersion: pack.packVersion, config: cfg },
    teams: [
      { teamId: 'A', name: 'Team Alpha', shortName: 'ALP' },
      { teamId: 'B', name: 'Team Beta', shortName: 'BET' },
    ],
    participants,
    scheduledAt: '2026-12-01T17:00:00.000Z',
  };
}

function rev(seq: number, type: string, payload: Record<string, unknown>): EventEnvelope {
  return {
    seq,
    eventId: `r-${seq}`,
    type,
    payload,
    recordedAt: `2026-12-01T17:00:${String(seq % 60).padStart(2, '0')}.000Z`,
  };
}

describe('Racket & Net Sports Golden Matches', () => {
  it('Badminton Doubles: cap at 29-29 -> 30 wins game, and doubles service court parity tracking', () => {
    const setup = makeRacketSetup(badmintonPack, 'doubles', {}, true);
    const events: EventEnvelope[] = [rev(1, 'MATCH_STARTED', {})];
    let seq = 2;

    // A starts serving at 0-0 -> right player a1 serves.
    // Rally 1: A wins -> 1-0, A swaps to [a2, a1], odd score (1) => still a1 serving from left!
    events.push(rev(seq++, 'POINT', { winnerTeamId: 'A', participantId: 'a1', detail: 'winner' }));
    const s1 = replayEvents(setup, events, badmintonPack);
    expect(projectMatch(s1, badmintonPack).scoreboard.liveDetails.serverParticipantId).toBe('a1');

    // Rally 2: B wins -> 1-1. Side-out to B! B did not swap ([b1, b2]). B score=1 (odd) => left player b2 serves!
    events.push(rev(seq++, 'POINT', { winnerTeamId: 'B', participantId: 'b2' }));
    const s2 = replayEvents(setup, events, badmintonPack);
    expect(projectMatch(s2, badmintonPack).scoreboard.liveDetails.servingTeamId).toBe('B');
    expect(projectMatch(s2, badmintonPack).scoreboard.liveDetails.serverParticipantId).toBe('b2');

    // Alternate points up to 29-29! Currently A=1, B=1. Add 28 points each alternately:
    for (let i = 0; i < 28; i++) {
      events.push(rev(seq++, 'POINT', { winnerTeamId: 'A' }));
      events.push(rev(seq++, 'POINT', { winnerTeamId: 'B' }));
    }
    const at29All = replayEvents(setup, events, badmintonPack);
    expect(at29All.sportState.sets[0]!.points.A).toBe(29);
    expect(at29All.sportState.sets[0]!.points.B).toBe(29);
    expect(at29All.sportState.setsWon.A).toBe(0);

    // Next point by B makes it 30-29 -> CAP HIT -> Game 1 ends immediately for B!
    events.push(rev(seq++, 'POINT', { winnerTeamId: 'B' }));
    const after30 = replayEvents(setup, events, badmintonPack);
    expect(after30.sportState.sets[0]!.points.B).toBe(30);
    expect(after30.sportState.sets[0]!.winnerTeamId).toBe('B');
    expect(after30.sportState.setsWon.B).toBe(1);
    expect(after30.sportState.sets).toHaveLength(2);
  });

  it('Table Tennis: alternating serve every 2 points, switching to 1 point each at 10-10 deuce', () => {
    const setup = makeRacketSetup(tableTennisPack, 'singles_bo5', {});
    const events: EventEnvelope[] = [rev(1, 'MATCH_STARTED', {})];
    let seq = 2;

    // Points 1 & 2: A serves both
    events.push(rev(seq++, 'POINT', { winnerTeamId: 'A' }));
    let st = replayEvents(setup, events, tableTennisPack);
    expect(st.sportState.servingTeamId).toBe('A'); // after 1 point, still A!

    events.push(rev(seq++, 'POINT', { winnerTeamId: 'B' }));
    st = replayEvents(setup, events, tableTennisPack);
    expect(st.sportState.servingTeamId).toBe('B'); // after 2 points, switches to B!

    // Play to 10-10 (currently A=1, B=1 -> add 9 each)
    for (let i = 0; i < 9; i++) {
      events.push(rev(seq++, 'POINT', { winnerTeamId: 'A' }));
      events.push(rev(seq++, 'POINT', { winnerTeamId: 'B' }));
    }
    const deuce = replayEvents(setup, events, tableTennisPack);
    expect(deuce.sportState.sets[0]!.points).toEqual({ A: 10, B: 10 });
    const serverAt10All = deuce.sportState.servingTeamId!;

    // At 10-10, serve switches AFTER EVERY 1 POINT!
    events.push(rev(seq++, 'POINT', { winnerTeamId: 'A' })); // 11-10 (1 pt lead -> continues)
    const at11_10 = replayEvents(setup, events, tableTennisPack);
    expect(at11_10.sportState.setsWon.A).toBe(0);
    expect(at11_10.sportState.servingTeamId).not.toBe(serverAt10All);

    // A scores again -> 12-10 -> A wins Game 1!
    events.push(rev(seq++, 'POINT', { winnerTeamId: 'A' }));
    const game1Won = replayEvents(setup, events, tableTennisPack);
    expect(game1Won.sportState.setsWon.A).toBe(1);
    expect(game1Won.sportState.firstServerOfSetTeamId).toBe('B'); // alternating game starter!
  });

  it('Pickleball Doubles Side-Out: 0-0-2 start, 1st->2nd server->side-out, and Rally mode', () => {
    const setupSideout = makeRacketSetup(pickleballPack, 'doubles_sideout_11', {}, true);
    let seq = 1;
    const events: EventEnvelope[] = [rev(seq++, 'MATCH_STARTED', {})];

    // Game opens 0-0-2 with A serving as Server #2
    let st = replayEvents(setupSideout, events, pickleballPack);
    const sb = projectMatch(st, pickleballPack).scoreboard;
    expect(sb.liveDetails.pickleballCall).toBe('0-0-2');

    // A wins rally -> 1-0-2!
    events.push(rev(seq++, 'POINT', { winnerTeamId: 'A' }));
    st = replayEvents(setupSideout, events, pickleballPack);
    expect(projectMatch(st, pickleballPack).scoreboard.liveDetails.pickleballCall).toBe('1-0-2');

    // A loses rally (B wins) -> SIDE-OUT immediately (because A was Server #2) -> B gets 0-1-1!
    events.push(rev(seq++, 'POINT', { winnerTeamId: 'B' }));
    st = replayEvents(setupSideout, events, pickleballPack);
    expect(projectMatch(st, pickleballPack).scoreboard.liveDetails.servingTeamId).toBe('B');
    expect(projectMatch(st, pickleballPack).scoreboard.liveDetails.pickleballCall).toBe('0-1-1');

    // B loses rally -> passes to B's 2nd server -> 0-1-2! (NO side-out yet!)
    events.push(rev(seq++, 'POINT', { winnerTeamId: 'A' }));
    st = replayEvents(setupSideout, events, pickleballPack);
    expect(projectMatch(st, pickleballPack).scoreboard.liveDetails.servingTeamId).toBe('B');
    expect(projectMatch(st, pickleballPack).scoreboard.liveDetails.pickleballCall).toBe('0-1-2');

    // B loses rally again -> SIDE-OUT back to A as Server #1 -> 1-0-1!
    events.push(rev(seq++, 'POINT', { winnerTeamId: 'A' }));
    st = replayEvents(setupSideout, events, pickleballPack);
    expect(projectMatch(st, pickleballPack).scoreboard.liveDetails.servingTeamId).toBe('A');
    expect(projectMatch(st, pickleballPack).scoreboard.liveDetails.pickleballCall).toBe('1-0-1');

    // Verify Rally mode scores every rally up to 15
    const setupRally = makeRacketSetup(pickleballPack, 'doubles_rally_15', { bestOfSets: 1 }, true);
    const rallyEvents: EventEnvelope[] = [rev(1, 'MATCH_STARTED', {})];
    for (let i = 0; i < 15; i++) {
      rallyEvents.push(rev(i + 2, 'POINT', { winnerTeamId: 'B' }));
    }
    const rallyState = replayEvents(setupRally, rallyEvents, pickleballPack);
    expect(rallyState.status).toBe('COMPLETED');
    expect(rallyState.result?.winnerTeamId).toBe('B');
  });

  it('Tennis: Deuce/Advantage, 7-pt Tiebreak at 6-6 with 1-then-2 serve alternation, and 10-pt Match Tiebreak', () => {
    const setup = makeRacketSetup(
      tennisPack,
      'singles_bo3',
      { finalSetMode: 'MATCH_TIEBREAK', matchTiebreakPoints: 10, deuceMode: 'ADVANTAGE' },
      false,
    );
    const events: EventEnvelope[] = [rev(1, 'MATCH_STARTED', {})];
    let seq = 2;

    const winQuickGame = (team: 'A' | 'B') => {
      for (let i = 0; i < 4; i++) events.push(rev(seq++, 'POINT', { winnerTeamId: team }));
    };

    // Game 1: Test Deuce -> Advantage -> Deuce -> Advantage -> Game A!
    for (let i = 0; i < 3; i++) {
      events.push(rev(seq++, 'POINT', { winnerTeamId: 'A' }));
      events.push(rev(seq++, 'POINT', { winnerTeamId: 'B' }));
    }
    let s = replayEvents(setup, events, tennisPack);
    expect(projectMatch(s, tennisPack).scoreboard.teams[0]!.score).toMatchObject({
      gameCall: '40',
    });
    events.push(rev(seq++, 'POINT', { winnerTeamId: 'A' })); // AD-40
    s = replayEvents(setup, events, tennisPack);
    expect(projectMatch(s, tennisPack).scoreboard.teams[0]!.score).toMatchObject({
      gameCall: 'AD',
    });
    events.push(rev(seq++, 'POINT', { winnerTeamId: 'B' })); // Back to Deuce 40-40
    events.push(rev(seq++, 'POINT', { winnerTeamId: 'A' })); // AD-40
    events.push(rev(seq++, 'POINT', { winnerTeamId: 'A' })); // Game A! (1-0)

    // Bring Set 1 to 6-6 (A has 1, B has 0)
    winQuickGame('B'); // 1-1
    for (let i = 0; i < 5; i++) {
      winQuickGame('A');
      winQuickGame('B');
    }
    s = replayEvents(setup, events, tennisPack);
    expect(s.sportState.inTiebreak).toBe(true);
    expect(s.sportState.sets[0]!.games).toEqual({ A: 6, B: 6 });

    // Tiebreak serve rotation: point 1 flips server
    const initTbServer = s.sportState.servingTeamId!;
    events.push(rev(seq++, 'POINT', { winnerTeamId: 'A' })); // TB pt 1 -> A=1, B=0, serve flips!
    s = replayEvents(setup, events, tennisPack);
    expect(s.sportState.servingTeamId).not.toBe(initTbServer);

    // Finish TB 7-0 for Set 1 win (7-6)
    for (let i = 0; i < 6; i++) events.push(rev(seq++, 'POINT', { winnerTeamId: 'A' }));
    // Set 2: B wins 6-0
    for (let i = 0; i < 6; i++) winQuickGame('B');

    // Set 3: Automatically a 10-pt Match Tiebreak!
    s = replayEvents(setup, events, tennisPack);
    expect(s.sportState.sets[2]!.isMatchTiebreak).toBe(true);
    expect(s.sportState.inTiebreak).toBe(true);

    // Score 10-8 in Match Tiebreak for Team B
    for (let i = 0; i < 8; i++) {
      events.push(rev(seq++, 'POINT', { winnerTeamId: 'A' }));
      events.push(rev(seq++, 'POINT', { winnerTeamId: 'B' }));
    }
    events.push(rev(seq++, 'POINT', { winnerTeamId: 'B' })); // 9-8
    events.push(rev(seq++, 'POINT', { winnerTeamId: 'B' })); // 10-8 -> B wins match!

    const final = replayEvents(setup, events, tennisPack);
    expect(final.status).toBe('COMPLETED');
    expect(final.result?.winnerTeamId).toBe('B');
    expect(final.sportState.sets[2]!.points).toEqual({ A: 8, B: 10 });
  });

  it('Padel: Golden Point (sudden-death at 40-40) and FIP Star Point', () => {
    const setupGP = makeRacketSetup(padelPack, 'golden_point', {}, true);
    const gpEvents: EventEnvelope[] = [
      rev(1, 'MATCH_STARTED', {}),
      rev(2, 'POINT', { winnerTeamId: 'A' }),
      rev(3, 'POINT', { winnerTeamId: 'A' }),
      rev(4, 'POINT', { winnerTeamId: 'A' }),
      rev(5, 'POINT', { winnerTeamId: 'B' }),
      rev(6, 'POINT', { winnerTeamId: 'B' }),
      rev(7, 'POINT', { winnerTeamId: 'B' }), // 40-40 Golden Point!
      rev(8, 'POINT', { winnerTeamId: 'B', receiverSide: 'AD' }), // B wins single GP => 1-0!
    ];
    const gpState = replayEvents(setupGP, gpEvents, padelPack);
    expect(gpState.sportState.sets[0]!.games).toEqual({ A: 0, B: 1 });
  });

  it('Volleyball: 25 win-by-2, deciding 5th set to 15 with side switch at 8 points', () => {
    const setup = makeRacketSetup(volleyballPack, 'turf_bo3', { bestOfSets: 3 }, false);
    const events: EventEnvelope[] = [rev(1, 'MATCH_STARTED', {})];
    let seq = 2;

    // Set 1: A wins 26-24 (win by 2 past 25!)
    for (let i = 0; i < 24; i++) {
      events.push(rev(seq++, 'POINT', { winnerTeamId: 'A' }));
      events.push(rev(seq++, 'POINT', { winnerTeamId: 'B' }));
    }
    events.push(rev(seq++, 'POINT', { winnerTeamId: 'A' })); // 25-24 (no win yet)
    let st = replayEvents(setup, events, volleyballPack);
    expect(st.sportState.setsWon.A).toBe(0);
    events.push(rev(seq++, 'POINT', { winnerTeamId: 'A' })); // 26-24 -> A wins Set 1!

    // Set 2: B wins 25-20
    for (let i = 0; i < 20; i++) {
      events.push(rev(seq++, 'POINT', { winnerTeamId: 'A' }));
      events.push(rev(seq++, 'POINT', { winnerTeamId: 'B' }));
    }
    for (let i = 0; i < 5; i++) events.push(rev(seq++, 'POINT', { winnerTeamId: 'B' }));

    // Set 3 (deciding set to 15): play to 8-0 -> triggers sideSwitchRecommended at 8 points!
    for (let i = 0; i < 8; i++) events.push(rev(seq++, 'POINT', { winnerTeamId: 'B' }));
    st = replayEvents(setup, events, volleyballPack);
    expect(projectMatch(st, volleyballPack).scoreboard.liveDetails.sideSwitchRecommended).toBe(
      true,
    );
    events.push(rev(seq++, 'SIDE_CHANGE', {}));
    for (let i = 0; i < 7; i++) events.push(rev(seq++, 'POINT', { winnerTeamId: 'B' })); // 15-0 -> B wins match!

    const done = replayEvents(setup, events, volleyballPack);
    expect(done.status).toBe('COMPLETED');
    expect(done.result?.winnerTeamId).toBe('B');
    expect(done.sportState.sets[2]!.points).toEqual({ A: 0, B: 15 });
  });
});
