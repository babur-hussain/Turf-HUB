import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import {
  applySingleEvent,
  badmintonPack,
  createInitialCoreState,
  cricketPack,
  CricketConfigSchema,
  EventEnvelope,
  footballPack,
  GoalSportConfigSchema,
  MatchSetup,
  padelPack,
  pickleballPack,
  projectMatch,
  RacketNetConfigSchema,
  replayEvents,
  simulateAndValidateChain,
  tableTennisPack,
  tennisPack,
  volleyballPack,
} from '../src';

function runFuzzedRacketMatch(
  sportId: 'BADMINTON' | 'TABLE_TENNIS' | 'PICKLEBALL' | 'TENNIS' | 'PADEL' | 'VOLLEYBALL',
  scoringMode: 'RALLY' | 'SIDEOUT' = 'RALLY',
  actions: Array<{ kind: 'POINT_T1' | 'POINT_T2' | 'UNDO' }>,
) {
  const packMap = {
    BADMINTON: badmintonPack,
    TABLE_TENNIS: tableTennisPack,
    PICKLEBALL: pickleballPack,
    TENNIS: tennisPack,
    PADEL: padelPack,
    VOLLEYBALL: volleyballPack,
  } as const;
  const pack = packMap[sportId];
  const cfg = RacketNetConfigSchema.parse({
    sportKind: sportId,
    format: sportId === 'PADEL' || sportId === 'PICKLEBALL' ? 'DOUBLES' : 'SINGLES',
    bestOfSets: 3,
    pointsToWinSet: sportId === 'BADMINTON' ? 21 : sportId === 'VOLLEYBALL' ? 25 : 11,
    scoringMode,
    setCapPoints: sportId === 'BADMINTON' ? 30 : null,
    deuceMode: sportId === 'PADEL' ? 'GOLDEN_POINT' : 'ADVANTAGE',
  });

  const setup: MatchSetup<any> = {
    matchId: `fuzz-${sportId}`,
    sport: sportId,
    ruleset: { packId: sportId, packVersion: pack.packVersion, config: cfg },
    teams: [
      { teamId: 'T1', name: 'Alpha', shortName: 'ALP' },
      { teamId: 'T2', name: 'Beta', shortName: 'BET' },
    ],
    participants: [
      { participantId: 'p1', displayName: 'P1', teamId: 'T1' },
      { participantId: 'p2', displayName: 'P2', teamId: 'T1' },
      { participantId: 'q1', displayName: 'Q1', teamId: 'T2' },
      { participantId: 'q2', displayName: 'Q2', teamId: 'T2' },
    ],
    scheduledAt: '2026-12-01T10:00:00.000Z',
  };

  let state = createInitialCoreState(setup, pack);
  const log: EventEnvelope[] = [];
  let seq = 1;

  const startEnv: EventEnvelope = {
    seq: seq++,
    eventId: 'fuzz-start',
    type: 'MATCH_STARTED',
    payload: {},
    recordedAt: '2026-12-01T10:00:00.000Z',
  };
  const startStep = applySingleEvent(state, startEnv, pack);
  expect(startStep.validation.valid).toBe(true);
  state = startStep.nextState;
  log.push(startEnv);

  for (const act of actions) {
    if (state.status === 'COMPLETED') break;

    if (act.kind === 'UNDO') {
      const candidate: EventEnvelope = {
        seq,
        eventId: `fuzz-${seq}`,
        type: 'UNDO',
        payload: { count: 1, reason: 'fuzz undo' },
        recordedAt: new Date(Date.parse('2026-12-01T10:00:00.000Z') + seq * 1000).toISOString(),
      };
      const res = simulateAndValidateChain(setup, log, [candidate], pack);
      if (res.valid) {
        log.push(candidate);
        seq++;
        state = res.state;
      }
      continue;
    }

    const env: EventEnvelope = {
      seq,
      eventId: `fuzz-${seq}`,
      type: 'POINT',
      payload: { winnerTeamId: act.kind === 'POINT_T1' ? 'T1' : 'T2' },
      recordedAt: new Date(Date.parse('2026-12-01T10:00:00.000Z') + seq * 1000).toISOString(),
    };
    const next = applySingleEvent(state, env, pack);
    if (next.validation.valid) {
      state = next.nextState;
      log.push(env);
      seq++;
    }
  }

  // Determinism invariant
  const s1 = replayEvents(setup, log, pack);
  const s2 = replayEvents(setup, log, pack);
  const p1 = projectMatch(s1, pack);
  const p2 = projectMatch(s2, pack);
  expect(p1.scoreboard).toEqual(p2.scoreboard);
  expect(p1.participantStats).toEqual(p2.participantStats);

  // Domain sanity: no negative points or sets
  const sportState: any = s1.sportState;
  for (const s of sportState.sets || []) {
    expect(s.points.T1).toBeGreaterThanOrEqual(0);
    expect(s.points.T2).toBeGreaterThanOrEqual(0);
  }
}

describe('Group 7C: Property-Based Fuzz Testing Across All Sport Packs', () => {
  it('fuzzes Racket & Net packs (Badminton, TT, Pickleball Rally/Sideout, Tennis, Padel, Volleyball) with random UNDOs', () => {
    fc.assert(
      fc.property(
        fc.constantFrom<
          'BADMINTON' | 'TABLE_TENNIS' | 'PICKLEBALL' | 'TENNIS' | 'PADEL' | 'VOLLEYBALL'
        >('BADMINTON', 'TABLE_TENNIS', 'PICKLEBALL', 'TENNIS', 'PADEL', 'VOLLEYBALL'),
        fc.constantFrom<'RALLY' | 'SIDEOUT'>('RALLY', 'SIDEOUT'),
        fc.array(
          fc.record({
            kind: fc.constantFrom<'POINT_T1' | 'POINT_T2' | 'UNDO'>(
              'POINT_T1',
              'POINT_T2',
              'POINT_T1',
              'UNDO',
            ),
          }),
          { minLength: 5, maxLength: 60 },
        ),
        (sport, mode, actions) => {
          const effectiveMode = sport === 'PICKLEBALL' ? mode : 'RALLY';
          runFuzzedRacketMatch(sport, effectiveMode, actions);
        },
      ),
      { numRuns: 60 },
    );
  });

  it('fuzzes Box Cricket deliveries + extras + UNDOs without negative/corrupted overs or runs', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            runsOffBat: fc.integer({ min: 0, max: 6 }),
            isWide: fc.boolean(),
            isNoBall: fc.boolean(),
          }),
          { minLength: 3, maxLength: 24 },
        ),
        deliveries => {
          const cfg = CricketConfigSchema.parse({
            oversPerInnings: 4,
            playersPerSide: 6,
            ballsPerOver: 6,
            wicketPenaltyRuns: 5,
            allowNegativeTeamScore: false,
          });
          const setup: MatchSetup<any> = {
            matchId: 'fuzz-cricket',
            sport: 'CRICKET',
            ruleset: { packId: 'CRICKET', packVersion: '1.0.0', config: cfg },
            teams: [
              { teamId: 'A', name: 'A', shortName: 'A' },
              { teamId: 'B', name: 'B', shortName: 'B' },
            ],
            participants: [
              { participantId: 'a1', displayName: 'A1', teamId: 'A' },
              { participantId: 'a2', displayName: 'A2', teamId: 'A' },
              { participantId: 'b1', displayName: 'B1', teamId: 'B' },
              { participantId: 'b2', displayName: 'B2', teamId: 'B' },
            ],
            scheduledAt: '2026-12-01T10:00:00.000Z',
          };

          let state = createInitialCoreState(setup, cricketPack);
          const envs: EventEnvelope[] = [
            {
              seq: 1,
              eventId: 'c1',
              type: 'MATCH_STARTED',
              payload: {},
              recordedAt: '2026-12-01T10:00:00.000Z',
            },
            {
              seq: 2,
              eventId: 'c2',
              type: 'INNINGS_STARTED',
              payload: {
                battingTeamId: 'A',
                bowlingTeamId: 'B',
                strikerId: 'a1',
                nonStrikerId: 'a2',
                bowlerId: 'b1',
              },
              recordedAt: '2026-12-01T10:00:01.000Z',
            },
          ];
          for (const e of envs) {
            state = applySingleEvent(state, e, cricketPack).nextState;
          }

          let seq = 3;
          let legalCount = 0;
          for (const d of deliveries) {
            if (state.status === 'COMPLETED' || legalCount >= 18) break;
            if (legalCount > 0 && legalCount % 6 === 0) {
              const curInn = (state.sportState as any).innings[0];
              if (!curInn.currentBowlerId) {
                const bowEnv: EventEnvelope = {
                  seq: seq++,
                  eventId: `cb-${seq}`,
                  type: 'BOWLER_SELECTED',
                  payload: { bowlerId: (legalCount / 6) % 2 === 1 ? 'b2' : 'b1' },
                  recordedAt: new Date(
                    Date.parse('2026-12-01T10:00:00.000Z') + seq * 1000,
                  ).toISOString(),
                };
                state = applySingleEvent(state, bowEnv, cricketPack).nextState;
                envs.push(bowEnv);
              }
            }

            const extras = d.isWide
              ? { type: 'wide', runs: 0 }
              : d.isNoBall
                ? { type: 'noball', runs: 0 }
                : undefined;
            const env: EventEnvelope = {
              seq: seq++,
              eventId: `cd-${seq}`,
              type: 'BALL',
              payload: { runsOffBat: d.isWide ? 0 : d.runsOffBat, extras },
              recordedAt: new Date(
                Date.parse('2026-12-01T10:00:00.000Z') + seq * 1000,
              ).toISOString(),
            };
            const step = applySingleEvent(state, env, cricketPack);
            if (step.validation.valid) {
              state = step.nextState;
              envs.push(env);
              if (!d.isWide && !d.isNoBall) legalCount += 1;
            }
          }

          const s1 = replayEvents(setup, envs, cricketPack);
          const s2 = replayEvents(setup, envs, cricketPack);
          const p1 = projectMatch(s1, cricketPack);
          const p2 = projectMatch(s2, cricketPack);
          expect(p1).toEqual(p2);
          const inn = (s1.sportState as any).innings[0];
          expect(inn.runs).toBeGreaterThanOrEqual(0);
          expect(inn.legalBalls).toBe(legalCount);
          expect(p1.scoreboard.teams[0]).toBeDefined();
        },
      ),
      { numRuns: 40 },
    );
  });

  it('fuzzes Football goals, cards, pauses & fouls deterministically', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            kind: fc.constantFrom<'GOAL_H' | 'GOAL_A' | 'FOUL_H' | 'PAUSE_RESUME'>(
              'GOAL_H',
              'GOAL_A',
              'FOUL_H',
              'PAUSE_RESUME',
            ),
          }),
          { minLength: 2, maxLength: 20 },
        ),
        actions => {
          const cfg = GoalSportConfigSchema.parse({
            periods: 2,
            periodDurationMinutes: 20,
            clockMode: 'STOPPED',
          });
          const setup: MatchSetup<any> = {
            matchId: 'fuzz-fb',
            sport: 'FOOTBALL',
            ruleset: { packId: 'FOOTBALL', packVersion: '1.0.0', config: cfg },
            teams: [
              { teamId: 'HOME', name: 'Home', shortName: 'H' },
              { teamId: 'AWAY', name: 'Away', shortName: 'A' },
            ],
            participants: [
              { participantId: 'h1', displayName: 'H1', teamId: 'HOME' },
              { participantId: 'a1', displayName: 'A1', teamId: 'AWAY' },
            ],
            scheduledAt: '2026-12-01T12:00:00.000Z',
          };

          const envs: EventEnvelope[] = [
            {
              seq: 1,
              eventId: 'fb1',
              type: 'MATCH_STARTED',
              payload: {},
              recordedAt: '2026-12-01T12:00:00.000Z',
            },
            {
              seq: 2,
              eventId: 'fb2',
              type: 'PERIOD_STARTED',
              payload: { periodIndex: 1 },
              recordedAt: '2026-12-01T12:00:01.000Z',
            },
          ];
          let seq = 3;
          let paused = false;

          for (const act of actions) {
            const ts = new Date(
              Date.parse('2026-12-01T12:00:00.000Z') + seq * 15_000,
            ).toISOString();
            if (act.kind === 'PAUSE_RESUME') {
              envs.push({
                seq: seq++,
                eventId: `fb-${seq}`,
                type: paused ? 'CLOCK_RESUMED' : 'CLOCK_PAUSED',
                payload: {},
                recordedAt: ts,
              });
              paused = !paused;
            } else if (act.kind === 'FOUL_H') {
              envs.push({
                seq: seq++,
                eventId: `fb-${seq}`,
                type: 'FOUL',
                payload: { teamId: 'HOME' },
                recordedAt: ts,
              });
            } else {
              envs.push({
                seq: seq++,
                eventId: `fb-${seq}`,
                type: 'GOAL',
                payload: {
                  teamId: act.kind === 'GOAL_H' ? 'HOME' : 'AWAY',
                  scorerId: act.kind === 'GOAL_H' ? 'h1' : 'a1',
                  type: 'regular',
                },
                recordedAt: ts,
              });
            }
          }

          const s1 = replayEvents(setup, envs, footballPack, { asOf: '2026-12-01T12:20:00.000Z' });
          const s2 = replayEvents(setup, envs, footballPack, { asOf: '2026-12-01T12:20:00.000Z' });
          const p1 = projectMatch(s1, footballPack, '2026-12-01T12:20:00.000Z');
          const p2 = projectMatch(s2, footballPack, '2026-12-01T12:20:00.000Z');
          expect(p1).toEqual(p2);
          for (const team of p1.scoreboard.teams) {
            expect(Number(team.score)).toBeGreaterThanOrEqual(0);
          }
        },
      ),
      { numRuns: 40 },
    );
  });
});
