import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  GoalSportPad,
  GoalSportSecondaryPanel,
  buildGoalSportHero,
} from '@/components/scoring/pads/GoalSportPad';
import {
  RacketNetPad,
  RacketSecondaryPanel,
  buildRacketHero,
} from '@/components/scoring/pads/RacketNetPad';
import { resolvePadFromRegistry } from '@/components/scoring/pads/pad-registry';
import type { MatchPadDetail } from '@/lib/scoring/sync';

function makeGoalDetail(overrides?: {
  sport?: 'FOOTBALL' | 'HOCKEY';
  depth?: 'QUICK' | 'STANDARD' | 'DETAILED';
  shootoutActive?: boolean;
}): MatchPadDetail {
  const isHockey = overrides?.sport === 'HOCKEY';
  return {
    match: {
      _id: 'match-goal-1',
      venueId: 'v1',
      groundId: 'g1',
      sport: isHockey ? 'HOCKEY' : 'FOOTBALL',
      variant: isHockey ? 'Field Hockey' : '7-a-side Turf',
      title: 'Evening Turf Cup',
      status: 'LIVE',
      scheduledAt: '2026-12-03T19:00:00Z',
      lastSeq: 6,
      revision: 1,
      visibility: 'LINK',
      ruleset: {
        packId: isHockey ? 'HOCKEY' : 'FOOTBALL',
        packVersion: '1.0.0',
        depth: overrides?.depth ?? 'QUICK',
        config: { periodDurationMinutes: isHockey ? 15 : 25, periods: isHockey ? 4 : 2 },
      },
      teams: [
        { teamId: 't1', name: 'Bandra FC', shortName: 'BFC', colour: '#0F766E' },
        { teamId: 't2', name: 'Dadar United', shortName: 'DUF', colour: '#B91C1C' },
      ],
      participants: [
        { participantId: 'p1', displayName: 'Aarav K', teamId: 't1' },
        { participantId: 'p2', displayName: 'Rohan S', teamId: 't1' },
        { participantId: 'p3', displayName: 'Zaid M', teamId: 't2' },
      ],
    },
    scoreboard: {
      teams: [
        { teamId: 't1', name: 'Bandra FC', shortName: 'BFC', score: 2, primaryText: '2' },
        { teamId: 't2', name: 'Dadar United', shortName: 'DUF', score: 1, primaryText: '1' },
      ],
      currentPeriod: isHockey ? 'Q_2' : 'HALF_1',
      clock: {
        isRunning: true,
        isPaused: false,
        elapsedSeconds: 425,
        remainingSeconds: 475,
        displayMinute: 8,
        stoppageMinutes: isHockey ? undefined : 2,
      },
      liveDetails: {
        shootout: {
          active: Boolean(overrides?.shootoutActive),
          completed: false,
          scores: { t1: 2, t2: 2 },
        },
        penaltyCornersAwarded: isHockey ? { t1: 3, t2: 1 } : undefined,
        activeSuspensions: isHockey
          ? {
              t2: [
                {
                  participantId: 'p3',
                  teamId: 't2',
                  cardType: 'GREEN',
                  remainingMs: 75_000,
                  lastResumedAt: null,
                },
              ],
            }
          : undefined,
        fouls: isHockey ? undefined : { t1: { 1: 2 }, t2: { 1: 1 } },
      },
    },
    scorecard: {
      sections: [
        {
          periods: [
            {
              periodNumber: 1,
              startedAt: new Date(Date.now() - 425_000).toISOString(),
              durationMinutes: 25,
            },
          ],
        },
      ],
    },
    timeline: [],
    participantStats: {
      p1: {
        participantId: 'p1',
        displayName: 'Aarav K',
        teamId: 't1',
        stats: { minutesPlayed: 14, goals: 1, yellowCards: 0, redCards: 0 },
      },
    },
    legalActions: {
      depth: overrides?.depth ?? 'QUICK',
      status: 'LIVE',
      availableEvents: [
        { eventType: 'GOAL', labelKey: 'g', requiredFields: [], optionalFields: [] },
        { eventType: 'CLOCK_PAUSED', labelKey: 'p', requiredFields: [], optionalFields: [] },
        { eventType: 'STOPPAGE_ADDED', labelKey: 's', requiredFields: [], optionalFields: [] },
        { eventType: 'PERIOD_ENDED', labelKey: 'e', requiredFields: [], optionalFields: [] },
        { eventType: 'CARD', labelKey: 'c', requiredFields: [], optionalFields: [] },
        { eventType: 'SUBSTITUTION', labelKey: 'sub', requiredFields: [], optionalFields: [] },
        ...(isHockey
          ? [{ eventType: 'SET_PIECE', labelKey: 'pc', requiredFields: [], optionalFields: [] }]
          : [{ eventType: 'FOUL', labelKey: 'f', requiredFields: [], optionalFields: [] }]),
      ],
      blockedEvents: [],
      requiredNext: [],
      warnings: [],
    },
  };
}

function makeRacketDetail(
  sport: 'BADMINTON' | 'TENNIS' | 'PICKLEBALL' | 'VOLLEYBALL',
): MatchPadDetail {
  return {
    match: {
      _id: `match-${sport}`,
      venueId: 'v1',
      groundId: 'g1',
      sport,
      variant: `${sport} Match`,
      title: `${sport} Court 1`,
      status: 'LIVE',
      scheduledAt: '2026-12-03T19:00:00Z',
      lastSeq: 18,
      revision: 1,
      visibility: 'LINK',
      ruleset: {
        packId: sport,
        packVersion: '1.0.0',
        depth: 'STANDARD',
        config: {
          format: sport === 'PICKLEBALL' ? 'DOUBLES' : 'SINGLES',
          liberoEnabled: sport === 'VOLLEYBALL',
        },
      },
      teams: [
        { teamId: 'ta', name: 'Meera N', shortName: 'MN', colour: '#0F766E' },
        { teamId: 'tb', name: 'Kavya P', shortName: 'KP', colour: '#1D4ED8' },
      ],
      participants: Array.from({ length: sport === 'VOLLEYBALL' ? 14 : 2 }, (_, idx) => ({
        participantId: `vp-${idx}`,
        displayName: `Player ${idx + 1}`,
        teamId: idx % 2 === 0 ? 'ta' : 'tb',
      })),
    },
    scoreboard: {
      currentPeriod: 'SET_2',
      teams: [
        {
          teamId: 'ta',
          name: 'Meera N',
          shortName: 'MN',
          primaryText: '1 (18)',
          secondaryText: '21 18',
        },
        {
          teamId: 'tb',
          name: 'Kavya P',
          shortName: 'KP',
          primaryText: '0 (17)',
          secondaryText: '16 17',
        },
      ],
      liveDetails: {
        servingTeamId: 'ta',
        serverNumber: 2,
        pickleballCall: sport === 'PICKLEBALL' ? '10-8-2' : undefined,
        sideSwitchRecommended: true,
        rotations:
          sport === 'VOLLEYBALL'
            ? { ta: ['vp-0', 'vp-2', 'vp-4', 'vp-6', 'vp-8', 'vp-10'], tb: [] }
            : undefined,
        liberoIds: sport === 'VOLLEYBALL' ? { ta: 'vp-12' } : undefined,
      },
    },
    scorecard: {
      sections: [
        { setNumber: 1, points: { ta: 21, tb: 16 }, games: { ta: 6, tb: 4 }, winnerTeamId: 'ta' },
        { setNumber: 2, points: { ta: 18, tb: 17 }, games: { ta: 5, tb: 5 } },
      ],
    },
    timeline: [],
    participantStats: {},
    legalActions: {
      depth: 'STANDARD',
      status: 'LIVE',
      availableEvents: [
        { eventType: 'POINT', labelKey: 'pt', requiredFields: [], optionalFields: [] },
        { eventType: 'SERVER_SET', labelKey: 'srv', requiredFields: [], optionalFields: [] },
        { eventType: 'SIDE_CHANGE', labelKey: 'sc', requiredFields: [], optionalFields: [] },
        { eventType: 'TIMEOUT', labelKey: 'to', requiredFields: [], optionalFields: [] },
        ...(sport === 'VOLLEYBALL'
          ? [
              { eventType: 'LINEUP_SET', labelKey: 'l', requiredFields: [], optionalFields: [] },
              {
                eventType: 'VOLLEYBALL_SUB',
                labelKey: 'vs',
                requiredFields: [],
                optionalFields: [],
              },
              {
                eventType: 'LIBERO_REPLACE',
                labelKey: 'lib',
                requiredFields: [],
                optionalFields: [],
              },
            ]
          : []),
      ],
      blockedEvents: [],
      requiredNext: [],
      warnings:
        sport === 'TENNIS'
          ? [{ code: 'DEUCE_ACTIVE', messageKey: 'deuce', severity: 'warning' }]
          : [],
    },
  };
}

describe('Group 3: Football, Hockey & Racket/Net Pads', () => {
  it('supports QUICK instant goals, stoppage time & shootout in Football GoalSportPad', () => {
    const fbQuick = makeGoalDetail({ sport: 'FOOTBALL', depth: 'QUICK' });
    const sendMock = vi.fn().mockResolvedValue(true);

    const { rerender } = render(
      <div>
        {buildGoalSportHero(fbQuick, 'light')}
        <GoalSportPad
          detail={fbQuick}
          scoringTheme="light"
          canInteract={true}
          spectatorPreview={false}
          soundEnabled={false}
          sendEvent={sendMock}
        />
      </div>,
    );

    fireEvent.click(screen.getByRole('button', { name: /Goal\s*Bandra FC/i }));
    expect(sendMock).toHaveBeenCalledWith(
      'GOAL',
      expect.objectContaining({ teamId: 't1', goalType: 'regular' }),
    );

    fireEvent.click(screen.getByRole('button', { name: "+2'" }));
    expect(sendMock).toHaveBeenCalledWith('STOPPAGE_ADDED', { minutes: 2 });

    // Shootout mode renders Scored / Missed controls
    const shootoutDetail = makeGoalDetail({ sport: 'FOOTBALL', shootoutActive: true });
    rerender(
      <GoalSportPad
        detail={shootoutDetail}
        scoringTheme="light"
        canInteract={true}
        spectatorPreview={false}
        soundEnabled={false}
        sendEvent={sendMock}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /Scored ✓/i }));
    expect(sendMock).toHaveBeenCalledWith(
      'PENALTY_SHOOTOUT_KICK',
      expect.objectContaining({ teamId: 't1', scored: true }),
    );
  });

  it('supports Hockey penalty corners, Green card option & active suspension Return-to-turf trigger', () => {
    const hkDetail = makeGoalDetail({ sport: 'HOCKEY', depth: 'STANDARD' });
    const sendMock = vi.fn().mockResolvedValue(true);
    const onEndSuspension = vi.fn();

    render(
      <div>
        <GoalSportSecondaryPanel
          detail={hkDetail}
          canInteract={true}
          onEndSuspension={onEndSuspension}
        />
        <GoalSportPad
          detail={hkDetail}
          scoringTheme="light"
          canInteract={true}
          spectatorPreview={false}
          soundEnabled={false}
          sendEvent={sendMock}
        />
      </div>,
    );

    expect(screen.getByText(/Active card suspensions/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Return to turf/i }));
    expect(onEndSuspension).toHaveBeenCalledWith('t2', 'p3');

    fireEvent.click(screen.getByRole('button', { name: /\+ PC BFC/i }));
    expect(sendMock).toHaveBeenCalledWith('SET_PIECE', {
      teamId: 't1',
      kind: 'PENALTY_CORNER',
      outcome: 'AWARDED',
    });

    fireEvent.click(screen.getByRole('button', { name: /Card \(Green\/Yellow\/Red\)/i }));
    expect(screen.getByRole('button', { name: 'GREEN' })).toBeTruthy();
  });

  it('renders Tennis deuce/side-switch, Pickleball Server #2 call, and Volleyball 6-player rotation + libero', () => {
    const sendMock = vi.fn().mockResolvedValue(true);

    // Tennis with deuce & side switch
    const tennis = makeRacketDetail('TENNIS');
    const { unmount: unmountTennis } = render(
      <div>
        {buildRacketHero(tennis, 'light')}
        <RacketSecondaryPanel detail={tennis} />
        <RacketNetPad
          detail={tennis}
          scoringTheme="light"
          canInteract={true}
          spectatorPreview={false}
          soundEnabled={false}
          sendEvent={sendMock}
        />
      </div>,
    );
    expect(screen.getByText('DEUCE / ADVANTAGE')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Confirm side change/i }));
    expect(sendMock).toHaveBeenCalledWith('SIDE_CHANGE', {});
    unmountTennis();

    // Pickleball doubles Server #2
    const pb = makeRacketDetail('PICKLEBALL');
    const { unmount: unmountPb } = render(
      <div>
        {buildRacketHero(pb, 'light')}
        <RacketNetPad
          detail={pb}
          scoringTheme="light"
          canInteract={true}
          spectatorPreview={false}
          soundEnabled={false}
          sendEvent={sendMock}
        />
      </div>,
    );
    expect(screen.getAllByText('10-8-2').length).toBeGreaterThan(0);
    expect(screen.getByText(/Serving #2/i)).toBeTruthy();
    unmountPb();

    // Volleyball rotation + Libero + Subs
    const vb = makeRacketDetail('VOLLEYBALL');
    render(
      <div>
        <RacketSecondaryPanel detail={vb} />
        <RacketNetPad
          detail={vb}
          scoringTheme="light"
          canInteract={true}
          spectatorPreview={false}
          soundEnabled={false}
          sendEvent={sendMock}
        />
      </div>,
    );
    expect(screen.getByText(/Court rotations/i)).toBeTruthy();
    expect(screen.getByRole('button', { name: /Set 6-player rotation/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Volleyball sub/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Libero replace/i })).toBeTruthy();
  });

  it('resolves Cricket, Goal-Sport, Hockey and all 6 Racket/Net packs from pad-registry', () => {
    for (const packId of [
      'CRICKET',
      'FOOTBALL',
      'HOCKEY',
      'BADMINTON',
      'TABLE_TENNIS',
      'PICKLEBALL',
      'TENNIS',
      'PADEL',
      'VOLLEYBALL',
    ]) {
      const resolved = resolvePadFromRegistry(packId);
      expect(resolved.Component.name, packId).not.toBe('PendingGroupPad');
    }
  });
});
