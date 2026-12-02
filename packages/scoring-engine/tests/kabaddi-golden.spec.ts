import { describe, expect, it } from 'vitest';
import * as fc from 'fast-check';
import {
  applySingleEvent,
  createInitialCoreState,
  defaultPackRegistry,
  EventEnvelope,
  KABADDI_STAT_DEFINITIONS,
  kabaddiPack,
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
    eventId: `kab-${seq}`,
    seq,
    type,
    payload,
    recordedAt: new Date(Date.parse('2026-12-01T16:00:00.000Z') + offsetSec * 1000).toISOString(),
    actorUserId: 'scorer-1',
  };
}

describe('Kabaddi Pack Golden, Edge-Case & Property Fuzz Tests', () => {
  const teams = [
    { teamId: 'A', name: 'Bulls', shortName: 'BUL' },
    { teamId: 'B', name: 'Titans', shortName: 'TIT' },
  ];
  const makeParticipants = () => [
    ...Array.from({ length: 7 }, (_, i) => ({
      participantId: `a${i + 1}`,
      displayName: `A${i + 1}`,
      teamId: 'A',
      isGuest: false,
    })),
    ...Array.from({ length: 7 }, (_, i) => ({
      participantId: `b${i + 1}`,
      displayName: `B${i + 1}`,
      teamId: 'B',
      isGuest: false,
    })),
  ];

  function makeSetup(
    variant = 'pro',
    depth: ScoringDepth = 'STANDARD',
    overrides: Record<string, unknown> = {},
  ): MatchSetup {
    const resolved = defaultPackRegistry.resolveAndFreezeConfig(
      'KABADDI',
      variant,
      overrides,
      depth,
    );
    return {
      matchId: `kab-${variant}-${depth}`,
      sport: 'KABADDI',
      variant,
      ruleset: {
        packId: 'KABADDI',
        packVersion: resolved.pack.packVersion,
        config: resolved.config,
        depth,
      },
      scheduledAt: '2026-12-01T16:00:00.000Z',
      teams,
      participants: makeParticipants(),
    };
  }

  it('Golden Pro Kabaddi: Bonus (>=6 only, 0 revivals), Super Raid (excludes All-Out), Super Tackle (revives 1 only), Do-or-Die across halftime, and All-Out (+2)', () => {
    const setup = makeSetup('pro', 'DETAILED');
    let st = createInitialCoreState(setup, kabaddiPack);
    st = applySingleEvent(st, ev(1, LifecycleEventType.MATCH_STARTED, {}), kabaddiPack).nextState;
    st = applySingleEvent(st, ev(2, 'HALF_STARTED', { halfNumber: 1 }, 1), kabaddiPack).nextState;

    // 1) A raids: 2 empty raids -> Do-or-Die armed for 3rd raid
    st = applySingleEvent(
      st,
      ev(3, 'RAID', { raidingTeamId: 'A', raiderId: 'a1', outcome: 'EMPTY' }, 10),
      kabaddiPack,
    ).nextState;
    st = applySingleEvent(
      st,
      ev(4, 'RAID', { raidingTeamId: 'A', raiderId: 'a2', outcome: 'EMPTY' }, 20),
      kabaddiPack,
    ).nextState;
    let proj = projectMatch(st, kabaddiPack);
    expect((proj.scoreboard.liveDetails.doOrDieStatus as any).A.isDoOrDieNext).toBe(true);

    // A's 3rd raid = Do-or-Die fails (gets tackled by b1 with 7 on mat): B +1, a2 OUT, A empty counter resets to 0
    st = applySingleEvent(
      st,
      ev(
        5,
        'RAID',
        { raidingTeamId: 'A', raiderId: 'a2', outcome: 'DO_OR_DIE_OUT', tacklerId: 'b1' },
        30,
      ),
      kabaddiPack,
    ).nextState;
    expect(st.sportState.scores.B).toBe(1);
    expect(st.sportState.onMatCount.A).toBe(6);
    expect(st.sportState.outQueue.A).toEqual(['a2']);
    expect(st.sportState.emptyRaidCount.A).toBe(0);

    // 2) B raids against 6 defenders on A's mat: scores Bonus ONLY! Should award B +1 WITHOUT reviving anyone if B had outs, and valid at 6 defenders
    st = applySingleEvent(
      st,
      ev(6, 'RAID', { raidingTeamId: 'B', raiderId: 'b1', outcome: 'SUCCESSFUL', bonus: true }, 40),
      kabaddiPack,
    ).nextState;
    expect(st.sportState.scores.B).toBe(2);

    // 3) Super Raid by A: touches 2 defenders + bonus (7 defenders on B) = 3 raid pts -> superRaid = true, revives a2 (1 of 2 touch pts), 0 extra for bonus
    st = applySingleEvent(
      st,
      ev(
        7,
        'RAID',
        {
          raidingTeamId: 'A',
          raiderId: 'a1',
          outcome: 'SUCCESSFUL',
          defendersOutIds: ['b1', 'b2'],
          bonus: true,
        },
        50,
      ),
      kabaddiPack,
    ).nextState;
    expect(st.sportState.scores.A).toBe(3);
    expect(st.sportState.onMatCount.A).toBe(7); // a2 revived!
    expect(st.sportState.outQueue.A).toEqual([]);
    expect(st.sportState.onMatCount.B).toBe(5); // b1, b2 out
    expect(st.sportState.outQueue.B).toEqual(['b1', 'b2']);
    expect(st.sportState.playerStats.a1!.superRaids).toBe(1);

    // Bonus with only 5 defenders on B's mat MUST be rejected!
    const illegalBonus = applySingleEvent(
      st,
      ev(8, 'RAID', { raidingTeamId: 'A', raiderId: 'a1', outcome: 'SUCCESSFUL', bonus: true }, 60),
      kabaddiPack,
    );
    expect(illegalBonus.validation.valid).toBe(false);

    // 4) Eliminate 2 more B defenders -> B down to 3 defenders on mat (outQueue: [b1, b2, b3, b4])
    st = applySingleEvent(
      st,
      ev(
        8,
        'RAID',
        {
          raidingTeamId: 'A',
          raiderId: 'a3',
          outcome: 'SUCCESSFUL',
          defendersOutIds: ['b3', 'b4'],
        },
        70,
      ),
      kabaddiPack,
    ).nextState;
    expect(st.sportState.onMatCount.B).toBe(3);

    // Now B has 3 defenders on mat and tackles A's raider a3 -> SUPER TACKLE (+2 to B)!
    // CRITICAL RULE: Super Tackle revives ONLY ONE player (b1, first in FIFO queue!), NOT 2!
    st = applySingleEvent(
      st,
      ev(
        9,
        'RAID',
        { raidingTeamId: 'A', raiderId: 'a3', outcome: 'TACKLED', tacklerId: 'b5' },
        80,
      ),
      kabaddiPack,
    ).nextState;
    expect(st.sportState.scores.B).toBe(4); // 2 + 2
    expect(st.sportState.onMatCount.B).toBe(4); // b1 revived!
    expect(st.sportState.outQueue.B).toEqual(['b2', 'b3', 'b4']); // FIFO preserved!
    expect(st.sportState.playerStats.b5!.superTackles).toBe(1);
    expect(st.sportState.playerStats.a3!.totalPoints).toBe(2);

    // 5) Pro Kabaddi Empty-Raid Carry-over across Halftime!
    st = applySingleEvent(
      st,
      ev(10, 'RAID', { raidingTeamId: 'B', raiderId: 'b5', outcome: 'EMPTY' }, 90),
      kabaddiPack,
    ).nextState;
    st = applySingleEvent(st, ev(11, 'HALF_ENDED', {}, 1200), kabaddiPack).nextState;
    st = applySingleEvent(
      st,
      ev(12, 'HALF_STARTED', { halfNumber: 2 }, 1300),
      kabaddiPack,
    ).nextState;
    expect(st.sportState.emptyRaidCount.B).toBe(1); // Carried across half!

    // 6) Complete All-Out on B (eliminate remaining b1, b5, b6, b7 -> 4 defenders)
    st = applySingleEvent(
      st,
      ev(
        13,
        'RAID',
        {
          raidingTeamId: 'A',
          raiderId: 'a1',
          outcome: 'SUCCESSFUL',
          defendersOutIds: ['b1', 'b5', 'b6', 'b7'],
        },
        1310,
      ),
      kabaddiPack,
    ).nextState;
    // A scores 4 touch + 2 All-Out = +6 (5 -> 11); a3 revived (+1); B full mat restored to 7!
    expect(st.sportState.scores.A).toBe(11);
    expect(st.sportState.teamCounters.A!.allOutsInflicted).toBe(1);
    expect(st.sportState.teamCounters.B!.allOutsConceded).toBe(1);
    expect(st.sportState.onMatCount.B).toBe(7);
    expect(st.sportState.outQueue.B).toEqual([]);

    // Detailed stat keys match KABADDI_STAT_DEFINITIONS
    proj = projectMatch(st, kabaddiPack);
    const detKeys = KABADDI_STAT_DEFINITIONS.filter(d => d.availableAtDepth.includes('DETAILED'))
      .map(d => d.key)
      .sort();
    expect(Object.keys(proj.participantStats.a1!.stats).sort()).toEqual(detKeys);
  });

  it('Golden Cards & Suspensions: Green->Yellow (2m temp off-mat, paused during half-time) & Yellow+All-Out & 2nd Yellow=Red', () => {
    const setup = makeSetup('pro', 'STANDARD');
    let st = createInitialCoreState(setup, kabaddiPack);
    st = applySingleEvent(st, ev(1, LifecycleEventType.MATCH_STARTED, {}), kabaddiPack).nextState;
    st = applySingleEvent(st, ev(2, 'HALF_STARTED', { halfNumber: 1 }, 0), kabaddiPack).nextState;

    // 2 Green cards on b1 escalate to Yellow (2m suspension)
    st = applySingleEvent(
      st,
      ev(3, 'CARD', { teamId: 'B', playerId: 'b1', cardType: 'GREEN' }, 10),
      kabaddiPack,
    ).nextState;
    expect(st.sportState.onMatCount.B).toBe(7);
    st = applySingleEvent(
      st,
      ev(4, 'CARD', { teamId: 'B', playerId: 'b1', cardType: 'GREEN' }, 20),
      kabaddiPack,
    ).nextState;
    expect(st.sportState.yellowSuspended.B).toHaveLength(1);
    expect(st.sportState.onMatCount.B).toBe(6);

    // Bonus still legal at 6 on mat (6 >= 6); eliminate remaining 6 players on B -> All-Out restores 6, b1 stays suspended!
    st = applySingleEvent(
      st,
      ev(
        5,
        'RAID',
        {
          raidingTeamId: 'A',
          raiderId: 'a1',
          outcome: 'SUCCESSFUL',
          defendersOutIds: ['b2', 'b3', 'b4', 'b5', 'b6', 'b7'],
        },
        50,
      ),
      kabaddiPack,
    ).nextState;
    expect(st.sportState.teamCounters.B!.allOutsConceded).toBe(1);
    expect(st.sportState.onMatCount.B).toBe(6); // b1 still suspended!
    expect(st.sportState.yellowSuspended.B).toHaveLength(1);

    // Advance clock past 2m (20s + 120s = 140s) -> b1 automatically returns on next raid!
    st = applySingleEvent(
      st,
      ev(6, 'RAID', { raidingTeamId: 'A', raiderId: 'a1', outcome: 'EMPTY' }, 150),
      kabaddiPack,
    ).nextState;
    expect(st.sportState.yellowSuspended.B).toHaveLength(0);
    expect(st.sportState.onMatCount.B).toBe(7);

    // 2nd Yellow on b1 -> Red expulsion (permanently excluded even after All-Out)
    st = applySingleEvent(
      st,
      ev(7, 'CARD', { teamId: 'B', playerId: 'b1', cardType: 'YELLOW' }, 160),
      kabaddiPack,
    ).nextState;
    expect(st.sportState.redExpelledIds).toContain('b1');
    expect(st.sportState.onMatCount.B).toBe(6);
  });

  it('Golden Tiebreak: Tied 2 halves -> 5-Raid Shootout (all 7 stay on mat, baulk=bonus) -> Golden Raid sudden death', () => {
    const setup = makeSetup('pro', 'QUICK');
    const st = replayEvents(
      setup,
      [
        ev(1, LifecycleEventType.MATCH_STARTED, {}),
        ev(2, 'HALF_STARTED', { halfNumber: 1 }, 0),
        ev(3, 'RAID', { raidingTeamId: 'A', outcome: 'SUCCESSFUL', defendersOutCount: 2 }, 10),
        ev(4, 'HALF_ENDED', {}, 1200),
        ev(5, 'HALF_STARTED', { halfNumber: 2 }, 1300),
        ev(6, 'RAID', { raidingTeamId: 'B', outcome: 'SUCCESSFUL', defendersOutCount: 2 }, 1310),
        ev(7, 'HALF_ENDED', {}, 2500),
        // Tied 2-2 -> enter 5-Raid Shootout!
        ev(8, 'TIEBREAK_STARTED', { firstRaiderTeamId: 'A' }, 2520),
        // 10 raids (5 each): A gets 1+1+0+0+0=2, B gets 1+1+0+0+0=2 -> still tied!
        ev(9, 'RAID', { raidingTeamId: 'A', outcome: 'SUCCESSFUL', bonus: true }, 2530),
        ev(10, 'RAID', { raidingTeamId: 'B', outcome: 'SUCCESSFUL', bonus: true }, 2540),
        ev(11, 'RAID', { raidingTeamId: 'A', outcome: 'SUCCESSFUL', bonus: true }, 2550),
        ev(12, 'RAID', { raidingTeamId: 'B', outcome: 'SUCCESSFUL', bonus: true }, 2560),
        ev(13, 'RAID', { raidingTeamId: 'A', outcome: 'EMPTY' }, 2570),
        ev(14, 'RAID', { raidingTeamId: 'B', outcome: 'EMPTY' }, 2580),
        ev(15, 'RAID', { raidingTeamId: 'A', outcome: 'EMPTY' }, 2590),
        ev(16, 'RAID', { raidingTeamId: 'B', outcome: 'EMPTY' }, 2600),
        ev(17, 'RAID', { raidingTeamId: 'A', outcome: 'EMPTY' }, 2610),
        ev(18, 'RAID', { raidingTeamId: 'B', outcome: 'EMPTY' }, 2620),
        // Still tied -> Golden Raid!
        ev(19, 'GOLDEN_RAID_STARTED', { firstRaiderTeamId: 'B' }, 2650),
        ev(20, 'RAID', { raidingTeamId: 'B', outcome: 'TACKLED' }, 2660), // A tackles B's golden raider -> A wins!
      ],
      kabaddiPack,
    );

    expect(st.status).toBe('COMPLETED');
    expect(st.result?.winnerTeamId).toBe('A');
    expect(st.result?.method).toBe('GOLDEN_RAID');
    expect(Object.keys(projectMatch(st, kabaddiPack).participantStats)).toHaveLength(0);
  });

  it('Property Fuzz Invariant: across random valid raids, onMat + outQueue + red + yellow === team roster capacity at every step', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            teamIdx: fc.integer({ min: 0, max: 1 }),
            touchMax: fc.integer({ min: 0, max: 3 }),
            tryBonus: fc.boolean(),
            raiderTackled: fc.boolean(),
          }),
          { minLength: 5, maxLength: 30 },
        ),
        raidSpecs => {
          const setup = makeSetup('pro', 'QUICK');
          let st = createInitialCoreState(setup, kabaddiPack);
          st = applySingleEvent(
            st,
            ev(1, LifecycleEventType.MATCH_STARTED, {}),
            kabaddiPack,
          ).nextState;
          st = applySingleEvent(
            st,
            ev(2, 'HALF_STARTED', { halfNumber: 1 }, 0),
            kabaddiPack,
          ).nextState;
          let seq = 3;

          for (const spec of raidSpecs) {
            const raidingTeam = spec.teamIdx === 0 ? 'A' : 'B';
            const defendingTeam = raidingTeam === 'A' ? 'B' : 'A';
            const defOnMat = st.sportState.onMatCount[defendingTeam]!;
            const touch = Math.min(spec.touchMax, defOnMat);
            const bonus = spec.tryBonus && defOnMat >= 6;
            const outcome = spec.raiderTackled
              ? 'TACKLED'
              : touch > 0 || bonus
                ? 'SUCCESSFUL'
                : 'EMPTY';

            const res = applySingleEvent(
              st,
              ev(
                seq++,
                'RAID',
                {
                  raidingTeamId: raidingTeam,
                  outcome,
                  defendersOutCount: touch,
                  bonus,
                },
                seq * 10,
              ),
              kabaddiPack,
            );
            expect(res.validation.valid).toBe(true);
            st = res.nextState;

            for (const tid of ['A', 'B']) {
              const totalAccounted =
                (st.sportState.onMatCount[tid] || 0) +
                (st.sportState.outCount[tid] || 0) +
                (st.sportState.yellowSuspended[tid]?.length || 0);
              expect(totalAccounted).toBe(st.sportState.teamMatCapacity[tid]);
              expect(st.sportState.onMatCount[tid]!).toBeGreaterThanOrEqual(1);
              expect(st.sportState.onMatCount[tid]!).toBeLessThanOrEqual(7);
            }
          }
        },
      ),
      { numRuns: 30 },
    );
  });

  it('Configurable Kabaddi judgment-call switches override PKL defaults cleanly when set', () => {
    // Switch A: superTackleRevivalCount=2, bonusRevivesPlayer=true, yellowCardForgivenOnAllOut=true, yellowCardPauseDuringBreak=false
    const setupCustom = makeSetup('pro', 'DETAILED', {
      superTackleRevivalCount: 2,
      bonusRevivesPlayer: true,
      yellowCardForgivenOnAllOut: true,
      yellowCardPauseDuringBreak: false,
    });
    let st = createInitialCoreState(setupCustom, kabaddiPack);
    st = applySingleEvent(st, ev(1, LifecycleEventType.MATCH_STARTED, {}), kabaddiPack).nextState;
    st = applySingleEvent(st, ev(2, 'HALF_STARTED', { halfNumber: 1 }, 0), kabaddiPack).nextState;

    // A gets 5 defenders out so B has 5 on mat? No, get 4 B players out so B has 3 defenders
    st = applySingleEvent(
      st,
      ev(
        3,
        'RAID',
        {
          raidingTeamId: 'A',
          raiderId: 'a1',
          outcome: 'SUCCESSFUL',
          defendersOutIds: ['b1', 'b2', 'b3', 'b4'],
        },
        10,
      ),
      kabaddiPack,
    ).nextState;
    expect(st.sportState.onMatCount.B).toBe(3);

    // B executes a Super Tackle on a2 -> with superTackleRevivalCount=2, TWO defenders (b1, b2) revive!
    st = applySingleEvent(
      st,
      ev(
        4,
        'RAID',
        { raidingTeamId: 'A', raiderId: 'a2', outcome: 'TACKLED', tacklerId: 'b5' },
        20,
      ),
      kabaddiPack,
    ).nextState;
    expect(st.sportState.onMatCount.B).toBe(5);
    expect(st.sportState.outCount.B).toBe(2);

    // A now has a2 out (outCount.A = 1) and scores Bonus ONLY against 5? No, B has 5 so put 1 A back then make A against 6 -> bring 1 back via raid or wait: add b3 back via B raid? Let's just use A empty? Wait B has 5, need 6 on B for bonus: B touches a3, wait a second: superTackle gave 1 A out (a2). Wait B raids and touches 1? No, check yellow card pause/all-out switches directly!
    // Put a1 on Yellow card at t=30s (remaining 120s), then end Half 1 at t=60s (remaining 90s), start Half 2 at t=200s -> with yellowCardPauseDuringBreak=false, wall clock elapsed > 120s so Yellow expires during break!
    st = applySingleEvent(
      st,
      ev(5, 'CARD', { teamId: 'A', playerId: 'a1', cardType: 'YELLOW' }, 30),
      kabaddiPack,
    ).nextState;
    expect(st.sportState.yellowSuspended.A?.length).toBe(1);
    st = applySingleEvent(st, ev(6, 'HALF_ENDED', {}, 60), kabaddiPack).nextState;
    st = applySingleEvent(st, ev(7, 'HALF_STARTED', { halfNumber: 2 }, 200), kabaddiPack).nextState;
    expect(st.sportState.yellowSuspended.A?.length).toBe(0);

    // Test yellowCardForgivenOnAllOut=true: Yellow card b6, then A eliminates all remaining B defenders -> b6 is forgiven on All-Out!
    st = applySingleEvent(
      st,
      ev(8, 'CARD', { teamId: 'B', playerId: 'b5', cardType: 'YELLOW' }, 210),
      kabaddiPack,
    ).nextState;
    const remainingB = [...(st.sportState.onMatIds.B || [])];
    st = applySingleEvent(
      st,
      ev(
        9,
        'RAID',
        { raidingTeamId: 'A', raiderId: 'a1', outcome: 'SUCCESSFUL', defendersOutIds: remainingB },
        220,
      ),
      kabaddiPack,
    ).nextState;
    expect(st.sportState.yellowSuspended.B?.length).toBe(0);
    expect(st.sportState.onMatCount.B).toBe(7);

    // Finally bonusRevivesPlayer=true: put a3 out, then A raids against 6+ defenders (7 on B) and scores bonus only -> a3 revives!
    st = applySingleEvent(
      st,
      ev(
        10,
        'RAID',
        { raidingTeamId: 'A', raiderId: 'a3', outcome: 'TACKLED', tacklerId: 'b1' },
        230,
      ),
      kabaddiPack,
    ).nextState;
    expect(st.sportState.outCount.A).toBe(1);
    st = applySingleEvent(
      st,
      ev(
        11,
        'RAID',
        { raidingTeamId: 'A', raiderId: 'a4', outcome: 'SUCCESSFUL', bonus: true },
        240,
      ),
      kabaddiPack,
    ).nextState;
    expect(st.sportState.outCount.A).toBe(0);
    expect(st.sportState.onMatCount.A).toBe(7);
  });
});
