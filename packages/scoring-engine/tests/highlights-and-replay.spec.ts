import { describe, expect, it } from 'vitest';
import {
  EventEnvelope,
  LifecycleEventType,
  MatchSetup,
  basketballPack,
  cricketPack,
  defaultPackRegistry,
  footballPack,
  kabaddiPack,
  projectMatch,
  replayEvents,
  replayMatchStateAtSeq,
} from '../src';

describe('Highlights extraction and point-in-time replayMatchStateAtSeq', () => {
  it('derives Cricket highlights (FOUR, SIX, WICKET, FIFTY, HAT_TRICK) and supports replay at seq N', () => {
    const cricResolved = defaultPackRegistry.resolveAndFreezeConfig(
      'CRICKET',
      'box_cricket',
      {
        oversPerInnings: 6,
        playersPerSide: 6,
        ballsPerOver: 6,
      },
      'DETAILED',
    );

    const setup: MatchSetup = {
      matchId: 'm-hl-cric',
      sport: 'CRICKET',
      variant: 'box_cricket',
      scheduledAt: '2026-12-03T10:00:00.000Z',
      ruleset: {
        packId: 'CRICKET',
        packVersion: cricResolved.pack.packVersion,
        depth: 'DETAILED',
        config: cricResolved.config,
      },
      teams: [
        { teamId: 't1', name: 'Alpha', shortName: 'ALP' },
        { teamId: 't2', name: 'Beta', shortName: 'BET' },
      ],
      participants: [
        { participantId: 'p1', displayName: 'Batter 1', teamId: 't1' },
        { participantId: 'p2', displayName: 'Batter 2', teamId: 't1' },
        { participantId: 'p3', displayName: 'Batter 3', teamId: 't1' },
        { participantId: 'p4', displayName: 'Batter 4', teamId: 't1' },
        { participantId: 'p5', displayName: 'Batter 5', teamId: 't1' },
        { participantId: 'b1', displayName: 'Bowler 1', teamId: 't2' },
        { participantId: 'b2', displayName: 'Bowler 2', teamId: 't2' },
      ],
    };

    const ts = (i: number) =>
      `2026-12-03T10:${String(Math.floor(i / 60)).padStart(2, '0')}:${String(i % 60).padStart(2, '0')}.000Z`;
    const events: EventEnvelope[] = [
      {
        seq: 1,
        eventId: 'e1',
        type: LifecycleEventType.MATCH_STARTED,
        payload: {},
        recordedAt: ts(1),
      },
      {
        seq: 2,
        eventId: 'e2',
        type: 'INNINGS_STARTED',
        payload: {
          battingTeamId: 't1',
          bowlingTeamId: 't2',
          strikerId: 'p1',
          nonStrikerId: 'p2',
          bowlerId: 'b1',
        },
        recordedAt: ts(2),
      },
    ];

    let seq = 3;
    const push = (type: string, payload: Record<string, unknown>) => {
      events.push({ seq, eventId: `ev-${seq}`, type, payload, recordedAt: ts(seq) });
      seq++;
    };

    // Over 1 (b1): five 6s + one 4 => p1 has 34 runs
    for (let i = 0; i < 5; i++) push('BALL', { runsOffBat: 6 });
    push('BALL', { runsOffBat: 4 });
    // Over 2 (b2): p2 takes 1 single, then p1 hits 3 sixes (p1=52 FIFTY!), then two dots
    push('BOWLER_SELECTED', { bowlerId: 'b2' });
    push('BALL', { runsOffBat: 1 });
    push('BALL', { runsOffBat: 6 });
    push('BALL', { runsOffBat: 6 });
    push('BALL', { runsOffBat: 6 });
    push('BALL', { runsOffBat: 0 });
    push('BALL', { runsOffBat: 0 });
    // Over 3 (b1): 3 consecutive wickets -> HAT_TRICK
    push('BOWLER_SELECTED', { bowlerId: 'b1' });
    push('BALL', { runsOffBat: 0, wicket: { type: 'bowled' } });
    push('BATTER_SELECTED', { batterId: 'p3' });
    push('BALL', { runsOffBat: 0, wicket: { type: 'bowled' } });
    push('BATTER_SELECTED', { batterId: 'p4' });
    push('BALL', { runsOffBat: 0, wicket: { type: 'caught' } });

    const full = projectMatch(replayEvents(setup, events, cricketPack), cricketPack);
    const kinds = (full.highlights || []).map(h => h.kind);
    expect(kinds).toContain('BOUNDARY_SIX');
    expect(kinds).toContain('BOUNDARY_FOUR');
    expect(kinds).toContain('FIFTY');
    expect(kinds).toContain('WICKET');
    expect(kinds).toContain('HAT_TRICK');

    // Replay strictly up to seq 5 (3 sixes = 18 runs, 0 wickets)
    const mid = projectMatch(replayMatchStateAtSeq(setup, events, cricketPack, 5), cricketPack);
    expect(mid.scoreboard.seq).toBe(5);
    expect(mid.scoreboard.teams[0]?.primaryText).toContain('18/0');
    expect(mid.highlights?.some(h => h.kind === 'WICKET')).toBe(false);
  });

  it('derives Football GOAL, Basketball THREE_POINTER, and Kabaddi ALL_OUT / SUPER_RAID', () => {
    const fbResolved = defaultPackRegistry.resolveAndFreezeConfig(
      'FOOTBALL',
      '5-a-side',
      {},
      'QUICK',
    );
    const fbSetup: MatchSetup = {
      matchId: 'm-fb-hl',
      sport: 'FOOTBALL',
      variant: '5-a-side',
      scheduledAt: '2026-12-03T10:00:00.000Z',
      ruleset: {
        packId: 'FOOTBALL',
        packVersion: fbResolved.pack.packVersion,
        depth: 'QUICK',
        config: fbResolved.config,
      },
      teams: [
        { teamId: 'h', name: 'Home', shortName: 'HOM' },
        { teamId: 'a', name: 'Away', shortName: 'AWY' },
      ],
      participants: [],
    };
    const fbEvents: EventEnvelope[] = [
      {
        seq: 1,
        eventId: '1',
        type: LifecycleEventType.MATCH_STARTED,
        payload: {},
        recordedAt: '2026-12-03T10:00:00.000Z',
      },
      {
        seq: 2,
        eventId: '2',
        type: 'PERIOD_STARTED',
        payload: { periodNumber: 1, periodType: 'REGULAR' },
        recordedAt: '2026-12-03T10:00:01.000Z',
      },
      {
        seq: 3,
        eventId: '3',
        type: 'GOAL',
        payload: { teamId: 'h', goalType: 'regular' },
        recordedAt: '2026-12-03T10:05:00.000Z',
      },
    ];
    const fbProj = projectMatch(replayEvents(fbSetup, fbEvents, footballPack), footballPack);
    expect(fbProj.highlights?.some(h => h.kind === 'GOAL')).toBe(true);

    const bkResolved = defaultPackRegistry.resolveAndFreezeConfig(
      'BASKETBALL',
      'fiba_5v5',
      {},
      'QUICK',
    );
    const bkSetup: MatchSetup = {
      matchId: 'm-bk-hl',
      sport: 'BASKETBALL',
      variant: 'fiba_5v5',
      scheduledAt: '2026-12-03T10:00:00.000Z',
      ruleset: {
        packId: 'BASKETBALL',
        packVersion: bkResolved.pack.packVersion,
        depth: 'QUICK',
        config: bkResolved.config,
      },
      teams: [
        { teamId: 'h', name: 'Home', shortName: 'HOM' },
        { teamId: 'a', name: 'Away', shortName: 'AWY' },
      ],
      participants: [],
    };
    const bkEvents: EventEnvelope[] = [
      {
        seq: 1,
        eventId: '1',
        type: LifecycleEventType.MATCH_STARTED,
        payload: {},
        recordedAt: '2026-12-03T10:00:00.000Z',
      },
      {
        seq: 2,
        eventId: '2',
        type: 'PERIOD_STARTED',
        payload: { periodNumber: 1, periodType: 'REGULAR' },
        recordedAt: '2026-12-03T10:00:01.000Z',
      },
      {
        seq: 3,
        eventId: '3',
        type: 'POINTS',
        payload: { teamId: 'h', points: 3, shotType: 'THREE' },
        recordedAt: '2026-12-03T10:02:00.000Z',
      },
    ];
    const bkProj = projectMatch(replayEvents(bkSetup, bkEvents, basketballPack), basketballPack);
    expect(bkProj.highlights?.some(h => h.kind === 'THREE_POINTER')).toBe(true);

    const kbResolved = defaultPackRegistry.resolveAndFreezeConfig('KABADDI', 'pro', {}, 'QUICK');
    const kbSetup: MatchSetup = {
      matchId: 'm-kb-hl',
      sport: 'KABADDI',
      variant: 'pro',
      scheduledAt: '2026-12-03T10:00:00.000Z',
      ruleset: {
        packId: 'KABADDI',
        packVersion: kbResolved.pack.packVersion,
        depth: 'QUICK',
        config: kbResolved.config,
      },
      teams: [
        { teamId: 't1', name: 'Raiders', shortName: 'RAI' },
        { teamId: 't2', name: 'Titans', shortName: 'TIT' },
      ],
      participants: [],
    };
    const kbEvents: EventEnvelope[] = [
      {
        seq: 1,
        eventId: '1',
        type: LifecycleEventType.MATCH_STARTED,
        payload: {},
        recordedAt: '2026-12-03T10:00:00.000Z',
      },
      {
        seq: 2,
        eventId: '2',
        type: 'HALF_STARTED',
        payload: { halfNumber: 1 },
        recordedAt: '2026-12-03T10:00:01.000Z',
      },
      {
        seq: 3,
        eventId: '3',
        type: 'RAID',
        payload: {
          outcome: 'SUCCESSFUL',
          raidingTeamId: 't1',
          defendersOutCount: 7,
          bonus: false,
        },
        recordedAt: '2026-12-03T10:01:00.000Z',
      },
    ];
    const kbProj = projectMatch(replayEvents(kbSetup, kbEvents, kabaddiPack), kabaddiPack);
    const kbKinds = (kbProj.highlights || []).map(h => h.kind);
    expect(kbKinds).toContain('ALL_OUT');
    expect(kbKinds).toContain('SUPER_RAID');
  });
});
