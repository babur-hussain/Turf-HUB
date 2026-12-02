import { describe, expect, it } from 'vitest';
import {
  applySingleEvent,
  createInitialCoreState,
  defaultPackRegistry,
  EventEnvelope,
  LifecycleEventType,
  MatchSetup,
  projectMatch,
  replayEvents,
  volleyballPack,
} from '../src';

function ev(seq: number, type: string, payload: Record<string, unknown>): EventEnvelope {
  return {
    eventId: `vb-${seq}`,
    seq,
    type,
    payload,
    recordedAt: '2026-12-01T19:00:00.000Z',
    actorUserId: 'scorer-1',
  };
}

describe('Volleyball S2 Enhancements: Rotation, Substitutions, Libero & Beach Variant', () => {
  const teams = [
    { teamId: 'A', name: 'Spikers', shortName: 'SPK' },
    { teamId: 'B', name: 'Blockers', shortName: 'BLK' },
  ];
  const participants = [
    ...Array.from({ length: 8 }, (_, i) => ({
      participantId: `a${i + 1}`,
      displayName: `A${i + 1}`,
      teamId: 'A',
      role: i === 7 ? 'LIBERO' : undefined,
      isGuest: false,
    })),
    ...Array.from({ length: 7 }, (_, i) => ({
      participantId: `b${i + 1}`,
      displayName: `B${i + 1}`,
      teamId: 'B',
      isGuest: false,
    })),
  ];

  it('tracks clockwise side-out rotation, enforces 6 subs/set, and enforces FIVB Libero back-row + completed-rally rules', () => {
    const resolved = defaultPackRegistry.resolveAndFreezeConfig(
      'VOLLEYBALL',
      'indoor_bo5',
      {
        trackRotation: true,
        liberoEnabled: true,
        maxSubsPerSet: 6,
      },
      'STANDARD',
    );

    const setup: MatchSetup = {
      matchId: 'vb-s2',
      sport: 'VOLLEYBALL',
      variant: 'indoor_bo5',
      ruleset: {
        packId: 'VOLLEYBALL',
        packVersion: resolved.pack.packVersion,
        config: resolved.config,
        depth: 'STANDARD',
      },
      scheduledAt: '2026-12-01T19:00:00.000Z',
      teams,
      participants,
    };

    let st = createInitialCoreState(setup, volleyballPack);
    st = applySingleEvent(
      st,
      ev(1, LifecycleEventType.MATCH_STARTED, {}),
      volleyballPack,
    ).nextState;

    // Set initial rotation [P1=a1, P2=a2, P3=a3, P4=a4, P5=a5, P6=a6], Libero=a8
    st = applySingleEvent(
      st,
      ev(2, 'LINEUP_SET', {
        teamId: 'A',
        positions: ['a1', 'a2', 'a3', 'a4', 'a5', 'a6'],
        liberoId: 'a8',
      }),
      volleyballPack,
    ).nextState;

    // Server initially A (a1); B wins point -> SIDE-OUT to B (A does not rotate yet)
    st = applySingleEvent(st, ev(3, 'POINT', { winnerTeamId: 'B' }), volleyballPack).nextState;
    expect(st.sportState.servingTeamId).toBe('B');
    expect(st.sportState.rotations!.A).toEqual(['a1', 'a2', 'a3', 'a4', 'a5', 'a6']);

    // A wins point while B was serving -> SIDE-OUT to A! Clockwise rotation: P1 becomes a2!
    st = applySingleEvent(st, ev(4, 'POINT', { winnerTeamId: 'A' }), volleyballPack).nextState;
    expect(st.sportState.servingTeamId).toBe('A');
    expect(st.sportState.serverParticipantId).toBe('a2');
    expect(st.sportState.rotations!.A).toEqual(['a2', 'a3', 'a4', 'a5', 'a6', 'a1']);

    // Libero (a8) cannot replace a front-row player (e.g. P2=a3 at index 1)
    const illegalFrontLib = applySingleEvent(
      st,
      ev(5, 'LIBERO_REPLACE', {
        teamId: 'A',
        inParticipantId: 'a8',
        outParticipantId: 'a3',
      }),
      volleyballPack,
    );
    expect(illegalFrontLib.validation.valid).toBe(false);

    // Libero CAN replace back-row P6 (a1 at index 5) — does NOT count toward maxSubsPerSet!
    st = applySingleEvent(
      st,
      ev(5, 'LIBERO_REPLACE', {
        teamId: 'A',
        inParticipantId: 'a8',
        outParticipantId: 'a1',
      }),
      volleyballPack,
    ).nextState;
    expect(st.sportState.rotations!.A![5]).toBe('a8');
    expect(st.sportState.volleyballSubsUsed!.A![1] || 0).toBe(0);

    // Regular player a1 replaces Libero a8 back out -> now completed rally required before a8 re-enters!
    st = applySingleEvent(
      st,
      ev(6, 'LIBERO_REPLACE', {
        teamId: 'A',
        inParticipantId: 'a1',
        outParticipantId: 'a8',
      }),
      volleyballPack,
    ).nextState;

    const immediateReentry = applySingleEvent(
      st,
      ev(7, 'LIBERO_REPLACE', {
        teamId: 'A',
        inParticipantId: 'a8',
        outParticipantId: 'a6',
      }),
      volleyballPack,
    );
    expect(immediateReentry.validation.valid).toBe(false);

    // Play 1 rally (POINT) -> now Libero CAN re-enter cleanly!
    st = applySingleEvent(st, ev(7, 'POINT', { winnerTeamId: 'A' }), volleyballPack).nextState;
    st = applySingleEvent(
      st,
      ev(8, 'LIBERO_REPLACE', {
        teamId: 'A',
        inParticipantId: 'a8',
        outParticipantId: 'a6',
      }),
      volleyballPack,
    ).nextState;

    // 6 tactical subs allowed in set 1, 7th rejected!
    let seq = 9;
    for (let i = 0; i < 6; i++) {
      const pair: [string, string] = i % 2 === 0 ? ['a7', 'a3'] : ['a3', 'a7'];
      st = applySingleEvent(
        st,
        ev(seq++, 'VOLLEYBALL_SUB', {
          teamId: 'A',
          inParticipantId: pair[0],
          outParticipantId: pair[1],
        }),
        volleyballPack,
      ).nextState;
    }
    const overSubLimit = applySingleEvent(
      st,
      ev(seq++, 'VOLLEYBALL_SUB', {
        teamId: 'A',
        inParticipantId: 'a7',
        outParticipantId: 'a3',
      }),
      volleyballPack,
    );
    expect(overSubLimit.validation.valid).toBe(false);
  });

  it('supports Beach Volleyball 2v2: 21-point sets, 15-pt decider, and 7-point / 5-point side-switch reminders', () => {
    const resolved = defaultPackRegistry.resolveAndFreezeConfig(
      'VOLLEYBALL',
      'beach',
      {},
      'STANDARD',
    );
    const setup: MatchSetup = {
      matchId: 'vb-beach',
      sport: 'VOLLEYBALL',
      variant: 'beach',
      ruleset: {
        packId: 'VOLLEYBALL',
        packVersion: resolved.pack.packVersion,
        config: resolved.config,
        depth: 'STANDARD',
      },
      scheduledAt: '2026-12-01T19:00:00.000Z',
      teams,
      participants: participants.filter(p => ['a1', 'a2', 'b1', 'b2'].includes(p.participantId)),
    };

    const events: EventEnvelope[] = [ev(1, LifecycleEventType.MATCH_STARTED, {})];
    let seq = 2;
    // Set 1: A leads 4-3 (sum=7 -> triggers Beach 7-pt side switch reminder!)
    for (let i = 0; i < 4; i++)
      events.push(ev(seq++, 'POINT', { winnerTeamId: 'A', participantId: 'a1' }));
    for (let i = 0; i < 3; i++)
      events.push(ev(seq++, 'POINT', { winnerTeamId: 'B', participantId: 'b1' }));

    const mid = replayEvents(setup, events, volleyballPack);
    expect(projectMatch(mid, volleyballPack).scoreboard.liveDetails.sideSwitchRecommended).toBe(
      true,
    );

    // Finish Set 1 (21-3) and Set 2 (21-0) -> Beach match win!
    for (let i = 0; i < 17; i++)
      events.push(ev(seq++, 'POINT', { winnerTeamId: 'A', participantId: 'a1' }));
    for (let i = 0; i < 21; i++)
      events.push(ev(seq++, 'POINT', { winnerTeamId: 'A', participantId: 'a2' }));

    const done = replayEvents(setup, events, volleyballPack);
    expect(done.status).toBe('COMPLETED');
    expect(done.result?.winnerTeamId).toBe('A');
    expect(done.sportState.sets[0]!.points).toEqual({ A: 21, B: 3 });
  });
});
