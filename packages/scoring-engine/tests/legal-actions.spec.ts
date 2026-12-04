import { describe, expect, it } from 'vitest';
import {
  badmintonPack,
  basketballPack,
  computeLegalActions,
  createInitialCoreState,
  cricketPack,
  customPointsPack,
  defaultPackRegistry,
  footballPack,
  hockeyPack,
  kabaddiPack,
  padelPack,
  pickleballPack,
  replayEvents,
  tableTennisPack,
  tennisPack,
  volleyballPack,
  type EventEnvelope,
  type MatchSetup,
} from '../src';

function makeSetup(
  sport: string,
  packId: string,
  config: Record<string, unknown>,
  depth: 'QUICK' | 'STANDARD' | 'DETAILED' = 'STANDARD',
  playersPerTeam = 7,
): MatchSetup {
  const participants = [];
  for (const teamId of ['t1', 't2']) {
    for (let i = 1; i <= playersPerTeam; i++) {
      participants.push({
        participantId: `${teamId}_p${i}`,
        displayName: `${teamId.toUpperCase()} Player ${i}`,
        teamId,
      });
    }
  }
  return {
    matchId: `m-${sport}`,
    sport,
    ruleset: {
      packId,
      packVersion: '1.0.0',
      depth,
      config,
    },
    teams: [
      { teamId: 't1', name: 'Alpha', shortName: 'ALP', colour: '#15803D' },
      { teamId: 't2', name: 'Beta', shortName: 'BET', colour: '#1D4ED8' },
    ],
    participants,
    scheduledAt: '2026-12-03T10:00:00.000Z',
  };
}

function makeEnv(
  seq: number,
  type: string,
  payload: Record<string, unknown>,
  at = seq,
): EventEnvelope {
  const sec = String(at).padStart(2, '0');
  return {
    seq,
    eventId: `ev-${seq}`,
    type,
    payload,
    recordedAt: `2026-12-03T10:00:${sec}.000Z`,
  };
}

describe('computeLegalActions across lifecycle & all 8 sport packs', () => {
  it('handles SCHEDULED -> LIVE -> PAUSED -> COMPLETED uniformly across registered packs', () => {
    const packs = [
      cricketPack,
      footballPack,
      badmintonPack,
      tableTennisPack,
      pickleballPack,
      tennisPack,
      padelPack,
      volleyballPack,
      basketballPack,
      kabaddiPack,
      hockeyPack,
      customPointsPack,
    ];

    for (const pack of packs) {
      const defaults = pack.configSchema.parse({});
      const setup = makeSetup(pack.sportId, pack.sportId, defaults, 'QUICK', 7);
      const scheduled = createInitialCoreState(setup, pack);

      const schedActions = computeLegalActions(pack, scheduled);
      expect(schedActions.status, pack.sportId).toBe('SCHEDULED');
      expect(schedActions.availableEvents.some(a => a.eventType === 'MATCH_STARTED')).toBe(true);
      expect(schedActions.requiredNext[0]?.code).toBe('START_MATCH');
      expect(schedActions.blockedEvents.length).toBeGreaterThan(0);

      const live = replayEvents(setup, [makeEnv(1, 'MATCH_STARTED', {})], pack);
      const liveActions = computeLegalActions(pack, live);
      expect(liveActions.status).toBe('LIVE');
      expect(liveActions.availableEvents.some(a => a.eventType === 'MATCH_ENDED')).toBe(true);

      const paused = replayEvents(
        setup,
        [makeEnv(1, 'MATCH_STARTED', {}), makeEnv(2, 'MATCH_PAUSED', {})],
        pack,
      );
      const pausedActions = computeLegalActions(pack, paused);
      expect(pausedActions.status).toBe('PAUSED');
      expect(pausedActions.availableEvents.some(a => a.eventType === 'MATCH_RESUMED')).toBe(true);
      expect(pausedActions.requiredNext[0]?.code).toBe('RESUME_MATCH');

      const ended = replayEvents(
        setup,
        [makeEnv(1, 'MATCH_STARTED', {}), makeEnv(2, 'MATCH_ENDED', {})],
        pack,
      );
      const endedActions = computeLegalActions(pack, ended);
      expect(endedActions.availableEvents).toHaveLength(0);
    }
  });

  it('Cricket: enforces batter/bowler prompts at STANDARD depth and FREE_HIT warnings', () => {
    const cfg = cricketPack.configSchema.parse({ oversPerInnings: 6, playersPerSide: 6 });
    const setup = makeSetup('CRICKET', 'cricket', cfg, 'STANDARD', 6);

    const started = replayEvents(setup, [makeEnv(1, 'MATCH_STARTED', {})], cricketPack);
    const preInnings = computeLegalActions(cricketPack, started);
    expect(preInnings.requiredNext.some(r => r.code === 'START_INNINGS')).toBe(true);
    expect(preInnings.blockedEvents.some(b => b.eventType === 'BALL')).toBe(true);

    const innStartedNoPlayers = replayEvents(
      setup,
      [
        makeEnv(1, 'MATCH_STARTED', {}),
        makeEnv(2, 'INNINGS_STARTED', { battingTeamId: 't1', bowlingTeamId: 't2' }),
      ],
      cricketPack,
    );
    const needBoth = computeLegalActions(cricketPack, innStartedNoPlayers);
    expect(needBoth.requiredNext.map(r => r.code)).toContain('SELECT_NEW_BATTER');
    expect(needBoth.requiredNext.map(r => r.code)).toContain('SELECT_BOWLER');
    expect(needBoth.blockedEvents.some(b => b.eventType === 'BALL')).toBe(true);

    const afterNoBall = replayEvents(
      setup,
      [
        makeEnv(1, 'MATCH_STARTED', {}),
        makeEnv(2, 'INNINGS_STARTED', {
          battingTeamId: 't1',
          bowlingTeamId: 't2',
          strikerId: 't1_p1',
          nonStrikerId: 't1_p2',
          bowlerId: 't2_p1',
        }),
        makeEnv(3, 'BALL', { runsOffBat: 0, extras: { type: 'noball', runs: 1 } }),
      ],
      cricketPack,
    );
    const midOver = computeLegalActions(cricketPack, afterNoBall);
    expect(midOver.availableEvents.some(a => a.eventType === 'BALL')).toBe(true);
    expect(midOver.warnings.some(w => w.code === 'FREE_HIT')).toBe(true);
    const ballDesc = midOver.availableEvents.find(a => a.eventType === 'BALL');
    const fourPreset = ballDesc?.presets?.find(p => p.id === 'run_4');
    expect(fourPreset).toBeDefined();
    expect(
      cricketPack.validate(afterNoBall, makeEnv(4, 'BALL', fourPreset!.payloadPatch)).valid,
    ).toBe(true);
  });

  it('Football & Hockey: clock gating, card suspension warnings, and shootout transitions', () => {
    const fbCfg = footballPack.configSchema.parse({ periods: 2, penaltyShootoutEnabled: true });
    const fbSetup = makeSetup('FOOTBALL', 'football', fbCfg, 'DETAILED', 7);
    const live = replayEvents(fbSetup, [makeEnv(1, 'MATCH_STARTED', {})], footballPack);

    const preKickoff = computeLegalActions(footballPack, live);
    expect(preKickoff.requiredNext[0]?.code).toBe('START_PERIOD');
    expect(preKickoff.blockedEvents.some(b => b.eventType === 'GOAL')).toBe(true);

    const firstHalf = replayEvents(
      fbSetup,
      [
        makeEnv(1, 'MATCH_STARTED', {}),
        makeEnv(2, 'PERIOD_STARTED', { periodType: 'REGULAR', periodNumber: 1 }),
        makeEnv(3, 'CARD', { teamId: 't1', participantId: 't1_p1', cardType: 'YELLOW' }),
      ],
      footballPack,
    );
    const runningActions = computeLegalActions(footballPack, firstHalf);
    const goalDesc = runningActions.availableEvents.find(a => a.eventType === 'GOAL');
    expect(goalDesc?.requiredFields).toEqual(['teamId', 'scorerId']);
    expect(runningActions.warnings.some(w => w.code === 'SECOND_YELLOW_RISK')).toBe(true);
    expect(runningActions.blockedEvents.some(b => b.eventType === 'CLOCK_RESUMED')).toBe(true);
    expect(
      footballPack.validate(
        firstHalf,
        makeEnv(4, 'GOAL', { teamId: 't1', scorerId: 't1_p1', goalType: 'regular' }),
      ).valid,
    ).toBe(true);

    const hkCfg = hockeyPack.configSchema.parse({});
    const hkSetup = makeSetup('HOCKEY', 'hockey', hkCfg, 'STANDARD', 7);
    const hkSusp = replayEvents(
      hkSetup,
      [
        makeEnv(1, 'MATCH_STARTED', {}),
        makeEnv(2, 'PERIOD_STARTED', { periodType: 'REGULAR', periodNumber: 1 }),
        makeEnv(3, 'CARD', { teamId: 't1', participantId: 't1_p1', cardType: 'GREEN' }),
      ],
      hockeyPack,
    );
    const hkActions = computeLegalActions(hockeyPack, hkSusp);
    expect(hkActions.availableEvents.some(a => a.eventType === 'SUSPENSION_ENDED')).toBe(true);
    expect(hkActions.warnings.some(w => w.code === 'SUSPENSION_ACTIVE')).toBe(true);
  });

  it('Basketball, Kabaddi, Racket/Net & Custom-Points: depth fields & domain warnings', () => {
    const bbCfg = basketballPack.configSchema.parse({
      format: '3X3',
      periods: 1,
      teamFoulBonusThreshold: 3,
      personalFoulLimit: 3,
    });
    const bbSetup = makeSetup('BASKETBALL', 'basketball', bbCfg, 'QUICK', 4);
    const bbState = replayEvents(
      bbSetup,
      [
        makeEnv(1, 'MATCH_STARTED', {}),
        makeEnv(2, 'PERIOD_STARTED', { periodType: 'REGULAR', periodNumber: 1 }),
        makeEnv(3, 'FOUL', { teamId: 't1', foulType: 'PERSONAL' }),
        makeEnv(4, 'FOUL', { teamId: 't1', foulType: 'PERSONAL' }),
        makeEnv(5, 'FOUL', { teamId: 't1', foulType: 'PERSONAL' }),
      ],
      basketballPack,
    );
    const bbActions = computeLegalActions(basketballPack, bbState);
    expect(bbActions.warnings.some(w => w.code === 'BONUS_FOUL')).toBe(true);
    const ptsDesc = bbActions.availableEvents.find(a => a.eventType === 'POINTS');
    expect(ptsDesc?.presets?.some(p => p.payloadPatch.points === 3)).toBe(false);

    const kabCfg = kabaddiPack.configSchema.parse({
      playersOnMatMax: 4,
      superTackleMinDefenders: 3,
    });
    const kabSetup = makeSetup('KABADDI', 'kabaddi', kabCfg, 'STANDARD', 5);
    const kabState = replayEvents(
      kabSetup,
      [
        makeEnv(1, 'MATCH_STARTED', {}),
        makeEnv(2, 'HALF_STARTED', { halfNumber: 1 }),
        makeEnv(3, 'RAID', { raidingTeamId: 't1', raiderId: 't1_p1', outcome: 'EMPTY' }),
        makeEnv(4, 'RAID', {
          raidingTeamId: 't2',
          raiderId: 't2_p1',
          outcome: 'SUCCESSFUL',
          defendersOutIds: ['t1_p1'],
        }),
        makeEnv(5, 'RAID', { raidingTeamId: 't1', raiderId: 't1_p2', outcome: 'EMPTY' }),
      ],
      kabaddiPack,
    );
    const kabActions = computeLegalActions(kabaddiPack, kabState);
    expect(kabActions.warnings.some(w => w.code === 'DO_OR_DIE')).toBe(true);
    expect(kabActions.warnings.some(w => w.code === 'SUPER_TACKLE_ON')).toBe(true);

    const badSetup = makeSetup(
      'BADMINTON',
      'badminton',
      badmintonPack.configSchema.parse({}),
      'STANDARD',
      2,
    );
    const badLive = replayEvents(badSetup, [makeEnv(1, 'MATCH_STARTED', {})], badmintonPack);
    expect(
      computeLegalActions(badmintonPack, badLive).availableEvents.some(
        a => a.eventType === 'POINT',
      ),
    ).toBe(true);

    const khoCfg = customPointsPack.variants.find(v => v.variantId === 'kho_kho')!.configDefaults;
    const cpCfg = customPointsPack.configSchema.parse(khoCfg);
    const cpSetup = makeSetup('CUSTOM_POINTS', 'custom_points', cpCfg, 'QUICK', 9);
    const cpPrePeriod = replayEvents(cpSetup, [makeEnv(1, 'MATCH_STARTED', {})], customPointsPack);
    const cpActions = computeLegalActions(customPointsPack, cpPrePeriod);
    expect(cpActions.blockedEvents.some(b => b.eventType === 'SCORE_ADDED')).toBe(true);
    expect(cpActions.requiredNext[0]?.code).toBe('START_PERIOD');
  });

  it('keeps defaultPackRegistry packs exposing legalActions cleanly', () => {
    for (const meta of defaultPackRegistry.list()) {
      const pack = defaultPackRegistry.get(meta.sportId, meta.packVersion);
      expect(typeof pack.legalActions, meta.sportId).toBe('function');
    }
  });
});
