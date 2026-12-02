import { describe, expect, it } from 'vitest';
import {
  applySingleEvent,
  createInitialCoreState,
  CUSTOM_POINTS_STAT_DEFINITIONS,
  customPointsPack,
  defaultPackRegistry,
  EventEnvelope,
  LifecycleEventType,
  MatchSetup,
  projectMatch,
  replayEvents,
  ScoringDepth,
  venueSportToPack,
} from '../src';

function ev(
  seq: number,
  type: string,
  payload: Record<string, unknown>,
  offsetSec = 0,
): EventEnvelope {
  return {
    eventId: `cp-${seq}`,
    seq,
    type,
    payload,
    recordedAt: new Date(Date.parse('2026-12-01T20:00:00.000Z') + offsetSec * 1000).toISOString(),
    actorUserId: 'scorer-1',
  };
}

describe('CUSTOM_POINTS Pack, Presets & Full SportType Mapping Tests', () => {
  const teams = [
    { teamId: 'T1', name: 'Red', shortName: 'RED' },
    { teamId: 'T2', name: 'Blue', shortName: 'BLU' },
  ];
  const participants = [
    { participantId: 'p1', displayName: 'P1', teamId: 'T1', isGuest: false },
    { participantId: 'p2', displayName: 'P2', teamId: 'T2', isGuest: false },
  ];

  function makeSetup(
    variant = 'blank',
    depth: ScoringDepth = 'QUICK',
    overrides: Record<string, unknown> = {},
  ): MatchSetup {
    const resolved = defaultPackRegistry.resolveAndFreezeConfig(
      'CUSTOM_POINTS',
      variant,
      overrides,
      depth,
    );
    return {
      matchId: `cp-${variant}-${depth}`,
      sport: 'CUSTOM_POINTS',
      variant,
      ruleset: {
        packId: 'CUSTOM_POINTS',
        packVersion: resolved.pack.packVersion,
        config: resolved.config,
        depth,
      },
      scheduledAt: '2026-12-01T20:00:00.000Z',
      teams,
      participants,
    };
  }

  it('Golden Kho Kho (KKFI preset): 4 turns (9m countdown), touch & pole_dive points, tied -> extra turn win', () => {
    const setup = makeSetup('kho_kho', 'STANDARD');
    const st = replayEvents(
      setup,
      [
        ev(1, LifecycleEventType.MATCH_STARTED, {}),
        ev(2, 'PERIOD_STARTED', { periodNumber: 1 }, 0),
        ev(3, 'SCORE_ADDED', { teamId: 'T1', pointTypeId: 'touch', participantId: 'p1' }, 30),
        ev(4, 'SCORE_ADDED', { teamId: 'T1', pointTypeId: 'pole_dive', participantId: 'p1' }, 60),
        ev(5, 'PERIOD_ENDED', {}, 540),
        ev(6, 'PERIOD_STARTED', { periodNumber: 2 }, 600),
        ev(
          7,
          'SCORE_ADDED',
          { teamId: 'T2', pointTypeId: 'touch', multiplier: 2, participantId: 'p2' },
          650,
        ),
        ev(8, 'PERIOD_ENDED', {}, 1140),
        ev(9, 'PERIOD_STARTED', { periodNumber: 3 }, 1200),
        ev(10, 'PERIOD_ENDED', {}, 1740),
        ev(11, 'PERIOD_STARTED', { periodNumber: 4 }, 1800),
        ev(12, 'PERIOD_ENDED', {}, 2340), // Tied 2-2 -> awaitingExtraPeriod!
      ],
      customPointsPack,
    );

    expect(st.status).toBe('LIVE');
    expect(st.sportState.awaitingExtraPeriod).toBe(true);

    let extra = applySingleEvent(
      st,
      ev(13, 'PERIOD_STARTED', { periodNumber: 5, periodType: 'EXTRA' }, 2400),
      customPointsPack,
    ).nextState;
    extra = applySingleEvent(
      extra,
      ev(14, 'SCORE_ADDED', { teamId: 'T1', pointTypeId: 'touch', participantId: 'p1' }, 2450),
      customPointsPack,
    ).nextState;
    extra = applySingleEvent(extra, ev(15, 'PERIOD_ENDED', {}, 2500), customPointsPack).nextState;
    // Note: in extra period, client explicitly triggers MATCH_ENDED or score resolution (since tieRule EXTRA_PERIOD lets multiple extra turns play until decided, then MATCH_ENDED!)
    extra = applySingleEvent(
      extra,
      ev(16, LifecycleEventType.MATCH_ENDED, {}, 2501),
      customPointsPack,
    ).nextState;
    expect(extra.status).toBe('COMPLETED');
    expect(extra.result?.winnerTeamId).toBe('T1');
    expect(extra.sportState.scores.T1).toBe(3);
    expect(projectMatch(extra, customPointsPack).participantStats.p1!.stats.points).toBe(3);
  });

  it('Throwball Best-of-3 Sets (25 win-by-2, 15-pt decider) & Tug-of-War Best-of-3 Pulls', () => {
    const setupTb = makeSetup('throwball', 'DETAILED');
    let st = createInitialCoreState(setupTb, customPointsPack);
    st = applySingleEvent(
      st,
      ev(1, LifecycleEventType.MATCH_STARTED, {}),
      customPointsPack,
    ).nextState;

    // Missing participantId at DETAILED rejected
    expect(
      applySingleEvent(
        st,
        ev(2, 'SCORE_ADDED', { teamId: 'T1', pointTypeId: 'point' }),
        customPointsPack,
      ).validation.valid,
    ).toBe(false);

    // Win 2 sets cleanly (25-0, 25-0) with multiplier=5
    let seq = 2;
    for (let s = 0; s < 2; s++) {
      for (let i = 0; i < 5; i++) {
        st = applySingleEvent(
          st,
          ev(seq++, 'SCORE_ADDED', {
            teamId: 'T1',
            pointTypeId: 'point',
            multiplier: 5,
            participantId: 'p1',
          }),
          customPointsPack,
        ).nextState;
      }
    }
    expect(st.status).toBe('COMPLETED');
    expect(st.result?.winnerTeamId).toBe('T1');
    expect(st.result?.method).toBe('BEST_OF_SETS');
    const detKeys = CUSTOM_POINTS_STAT_DEFINITIONS.filter(d =>
      d.availableAtDepth.includes('DETAILED'),
    )
      .map(d => d.key)
      .sort();
    expect(
      Object.keys(projectMatch(st, customPointsPack).participantStats.p1!.stats).sort(),
    ).toEqual(detKeys);

    // Tug of War 2-1 pulls
    const setupTow = makeSetup('tug_of_war', 'QUICK');
    const tow = replayEvents(
      setupTow,
      [
        ev(1, LifecycleEventType.MATCH_STARTED, {}),
        ev(2, 'SCORE_ADDED', { teamId: 'T1', pointTypeId: 'pull_win' }),
        ev(3, 'SCORE_ADDED', { teamId: 'T2', pointTypeId: 'pull_win' }),
        ev(4, 'SCORE_ADDED', { teamId: 'T2', pointTypeId: 'pull_win' }),
      ],
      customPointsPack,
    );
    expect(tow.status).toBe('COMPLETED');
    expect(tow.result?.winnerTeamId).toBe('T2');
  });

  it('Enforces NOTE moderation (strips HTML, rejects URLs) & rejects degenerate custom configs', () => {
    const setup = makeSetup('blank', 'QUICK');
    let st = createInitialCoreState(setup, customPointsPack);
    st = applySingleEvent(
      st,
      ev(1, LifecycleEventType.MATCH_STARTED, {}),
      customPointsPack,
    ).nextState;

    const badLink = applySingleEvent(
      st,
      ev(2, 'NOTE', { text: 'Visit https://spam.example.com now!' }),
      customPointsPack,
    );
    expect(badLink.validation.valid).toBe(false);

    const htmlNote = applySingleEvent(
      st,
      ev(2, 'NOTE', { text: '<b>Clean</b>  break  <b>time</b>' }),
      customPointsPack,
    );
    expect(htmlNote.validation.valid).toBe(true);
    expect(htmlNote.nextState.sportState.timeline.at(-1)?.data.text).toBe('Clean break time');

    // Reject duplicate pointType ids and even set count for BEST_OF_SETS
    expect(() =>
      defaultPackRegistry.resolveAndFreezeConfig('CUSTOM_POINTS', 'blank', {
        pointTypes: [
          { id: 'dup', label: 'A', value: 1 },
          { id: 'dup', label: 'B', value: 2 },
        ],
      }),
    ).toThrow();
    expect(() =>
      defaultPackRegistry.resolveAndFreezeConfig('CUSTOM_POINTS', 'blank', {
        winRule: 'BEST_OF_SETS',
        periodsOrSets: 2,
        targetScorePerSet: 15,
      }),
    ).toThrow();
  });

  it('Maps EVERY SportType + non-registered presets cleanly with customPointsPack registered', () => {
    const allVenueSports = [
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
      'KHO_KHO',
      'THROWBALL',
      'DODGEBALL',
      'TUG_OF_WAR',
      'CUSTOM_POINTS',
    ];
    for (const sp of allVenueSports) {
      const m = venueSportToPack(sp, defaultPackRegistry);
      expect(defaultPackRegistry.has(m.packId)).toBe(true);
      expect(m.warning).toBeUndefined();
    }
  });
});
