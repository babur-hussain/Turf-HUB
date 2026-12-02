import { describe, it, expect } from 'vitest';
import {
  footballPack,
  GoalSportConfig,
  GoalSportConfigSchema,
  EventEnvelope,
  MatchSetup,
  projectMatch,
  replayEvents,
  applySingleEvent,
  ScoringErrorCode,
} from '../src';

function makeFootballSetup(overrides: Partial<GoalSportConfig> = {}): MatchSetup<GoalSportConfig> {
  const cfg = GoalSportConfigSchema.parse({
    periods: 2,
    periodDurationMinutes: 20,
    clockMode: 'STOPPED',
    extraTimeEnabled: true,
    extraTimePeriods: 2,
    extraTimeDurationMinutes: 5,
    penaltyShootoutEnabled: true,
    rollingSubs: true,
    ...overrides,
  });
  return {
    matchId: 'football-golden',
    sport: 'FOOTBALL',
    variant: '5-a-side',
    ruleset: { packId: 'FOOTBALL', packVersion: '1.0.0', config: cfg },
    teams: [
      { teamId: 'HOME', name: 'FC Warriors', shortName: 'FCW' },
      { teamId: 'AWAY', name: 'United Stars', shortName: 'UNS' },
    ],
    participants: [
      { participantId: 'h1', displayName: 'Kiran', teamId: 'HOME' },
      { participantId: 'h2', displayName: 'Raju', teamId: 'HOME' },
      { participantId: 'h3', displayName: 'Amit', teamId: 'HOME', role: 'SUB' },
      { participantId: 'a1', displayName: 'Vikram', teamId: 'AWAY' },
      { participantId: 'a2', displayName: 'Neeraj', teamId: 'AWAY' },
      { participantId: 'a3', displayName: 'Gaurav', teamId: 'AWAY', role: 'SUB' },
    ],
    scheduledAt: '2026-12-01T19:00:00.000Z',
  };
}

function fev(
  seq: number,
  type: string,
  payload: Record<string, unknown>,
  minuteOffset: number,
): EventEnvelope {
  const ts = new Date(Date.parse('2026-12-01T19:00:00.000Z') + minuteOffset * 60_000).toISOString();
  return { seq, eventId: `f-${seq}`, type, payload, recordedAt: ts };
}

describe('Football Pack: Clock, Cards, Rolling Subs, Extra Time & Shootout', () => {
  it('computes server-authoritative clock accurately across pauses, stoppage time, rolling subs, and minutes played', () => {
    const setup = makeFootballSetup({ clockMode: 'STOPPED', periodDurationMinutes: 20 });
    const events: EventEnvelope[] = [
      fev(1, 'MATCH_STARTED', {}, 0),
      fev(2, 'PERIOD_STARTED', { periodNumber: 1, periodType: 'REGULAR' }, 0),
      // Clock paused from minute 5 to minute 8 (3 minutes pause ignored in STOPPED active clock)
      fev(3, 'CLOCK_PAUSED', { reason: 'Injury' }, 5),
      fev(4, 'CLOCK_RESUMED', {}, 8),
      // Sub h1 out for h3 at min 13 (10 active minutes played by h1 if STOPPED: t=0..5 + t=8..13 = 10 min)
      fev(5, 'SUBSTITUTION', { teamId: 'HOME', outParticipantId: 'h1', inParticipantId: 'h3' }, 13),
      // Goal by h3 assisted by h2 at min 15
      fev(6, 'GOAL', { teamId: 'HOME', scorerId: 'h3', assistId: 'h2', goalType: 'regular' }, 15),
      // Stoppage added (+2m)
      fev(7, 'STOPPAGE_ADDED', { minutes: 2 }, 22),
      // Rolling sub brings h1 back in for h2 at min 22
      fev(8, 'SUBSTITUTION', { teamId: 'HOME', outParticipantId: 'h2', inParticipantId: 'h1' }, 22),
      fev(9, 'PERIOD_ENDED', {}, 24),
    ];

    const state = replayEvents(setup, events, footballPack);
    const proj = projectMatch(state, footballPack, '2026-12-01T19:24:00.000Z');

    // Verify clock calculation while active at minute 10 (5 + 2 active mins past pause = 7 mins = 420s)
    const midState = replayEvents(setup, events.slice(0, 4), footballPack);
    const midProj = projectMatch(midState, footballPack, '2026-12-01T19:10:00.000Z');
    expect(midProj.scoreboard.clock?.elapsedSeconds).toBe(420); // 7 * 60

    // Stats check after period 1:
    // h1 played 0..5 (5m) + 8..13 (5m) + 22..24 (2m) = 12 mins! And HOME conceded 0 -> cleanSheet true!
    expect(proj.participantStats.h1?.stats.minutesPlayed).toBe(12);
    expect(proj.participantStats.h1?.stats.cleanSheet).toBe(true);
    expect(proj.participantStats.h3?.stats.goals).toBe(1);
    expect(proj.participantStats.h2?.stats.assists).toBe(1);
  });

  it('automatically converts second yellow card into SECOND_YELLOW_RED and blocks sent-off player', () => {
    const setup = makeFootballSetup();
    const events: EventEnvelope[] = [
      fev(1, 'MATCH_STARTED', {}, 0),
      fev(2, 'PERIOD_STARTED', { periodNumber: 1 }, 0),
      fev(3, 'CARD', { participantId: 'a1', cardType: 'YELLOW' }, 4),
      fev(4, 'CARD', { participantId: 'a1', cardType: 'YELLOW' }, 9),
    ];

    const state = replayEvents(setup, events, footballPack);
    expect(state.sportState.cards).toHaveLength(2);
    expect(state.sportState.cards[1]!.cardType).toBe('SECOND_YELLOW_RED');
    expect(state.sportState.sentOffIds).toContain('a1');

    // Subsequent goal or sub for expelled a1 must fail
    const badGoal = applySingleEvent(
      state,
      fev(5, 'GOAL', { teamId: 'AWAY', scorerId: 'a1' }, 10),
      footballPack,
    );
    expect(badGoal.validation.valid).toBe(false);
    if (!badGoal.validation.valid) {
      expect(badGoal.validation.code).toBe(ScoringErrorCode.RULE_VIOLATION);
    }

    const proj = projectMatch(state, footballPack);
    expect(proj.participantStats.a1?.stats.yellowCards).toBe(1);
    expect(proj.participantStats.a1?.stats.redCards).toBe(1);
  });

  it('handles draw after regular time -> Extra Time -> Penalty Shootout early win & sudden death', () => {
    const setup = makeFootballSetup({ extraTimeEnabled: true, penaltyShootoutEnabled: true });
    const events: EventEnvelope[] = [
      fev(1, 'MATCH_STARTED', {}, 0),
      fev(2, 'PERIOD_STARTED', { periodNumber: 1, periodType: 'REGULAR' }, 0),
      fev(3, 'GOAL', { teamId: 'HOME', scorerId: 'h1' }, 10),
      fev(4, 'PERIOD_ENDED', {}, 20),
      fev(5, 'PERIOD_STARTED', { periodNumber: 2, periodType: 'REGULAR' }, 25),
      fev(6, 'GOAL', { teamId: 'AWAY', scorerId: 'a1' }, 35),
      fev(7, 'PERIOD_ENDED', {}, 45),
      // Tied 1-1 -> Extra time (2 periods of 5m)
      fev(8, 'PERIOD_STARTED', { periodNumber: 3, periodType: 'EXTRA_TIME' }, 50),
      fev(9, 'PERIOD_ENDED', {}, 55),
      fev(10, 'PERIOD_STARTED', { periodNumber: 4, periodType: 'EXTRA_TIME' }, 56),
      fev(11, 'PERIOD_ENDED', {}, 61),
      // Still 1-1 -> Penalty Shootout!
      fev(12, 'PENALTY_SHOOTOUT_STARTED', { firstKickerTeamId: 'HOME' }, 63),
      // Round 1: H scores, A misses
      fev(13, 'PENALTY_SHOOTOUT_KICK', { teamId: 'HOME', kickerId: 'h1', scored: true }, 64),
      fev(14, 'PENALTY_SHOOTOUT_KICK', { teamId: 'AWAY', kickerId: 'a1', scored: false }, 64),
      // Round 2: H scores, A misses
      fev(15, 'PENALTY_SHOOTOUT_KICK', { teamId: 'HOME', kickerId: 'h2', scored: true }, 65),
      fev(16, 'PENALTY_SHOOTOUT_KICK', { teamId: 'AWAY', kickerId: 'a2', scored: false }, 65),
      // Round 3: H scores (3-0, Away only has 3 kicks? Wait: after H scores 3-0 and A has 3 remaining, A misses 3rd => 3-0 with 2 kicks left => insurmountable! Shootout ends!)
      fev(17, 'PENALTY_SHOOTOUT_KICK', { teamId: 'HOME', kickerId: 'h3', scored: true }, 66),
      fev(18, 'PENALTY_SHOOTOUT_KICK', { teamId: 'AWAY', kickerId: 'a3', scored: false }, 66),
    ];

    const state = replayEvents(setup, events, footballPack);
    expect(state.status).toBe('COMPLETED');
    expect(state.result?.status).toBe('WIN');
    expect(state.result?.winnerTeamId).toBe('HOME');
    expect(state.result?.method).toBe('PENALTY_SHOOTOUT');
    expect(state.result?.summary.params).toEqual({
      winnerTeamId: 'HOME',
      winnerPenalties: 3,
      loserPenalties: 0,
    });
  });
});
