import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ScoringPadShell } from '@/components/scoring/ScoringPadShell';
import {
  BasketballPad,
  BasketballSecondaryPanel,
  buildBasketballHero,
} from '@/components/scoring/pads/BasketballPad';
import {
  KabaddiPad,
  KabaddiSecondaryPanel,
  buildKabaddiHero,
} from '@/components/scoring/pads/KabaddiPad';
import {
  CustomPointsPad,
  CustomPointsSecondaryPanel,
  buildCustomPointsHero,
} from '@/components/scoring/pads/CustomPointsPad';
import { resolvePadFromRegistry } from '@/components/scoring/pads/pad-registry';
import type { MatchPadDetail } from '@/lib/scoring/sync';

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

function makeBbDetail(format: '5V5' | '3X3'): MatchPadDetail {
  return {
    match: {
      _id: `bb-${format}`,
      venueId: 'v1',
      groundId: 'g1',
      sport: format === '3X3' ? 'BASKETBALL_3X3' : 'BASKETBALL',
      variant: format,
      title: 'Court A',
      status: 'LIVE',
      scheduledAt: '2026-12-03T19:00:00Z',
      lastSeq: 10,
      revision: 1,
      visibility: 'LINK',
      ruleset: {
        packId: 'BASKETBALL',
        packVersion: '1.0.0',
        depth: 'STANDARD',
        config: {
          format,
          pointValues: format === '3X3' ? [1, 2] : [1, 2, 3],
          periodDurationMinutes: 10,
        },
      },
      teams: [
        { teamId: 'h', name: 'Mumbai Hoops', shortName: 'MUM', colour: '#0F766E' },
        { teamId: 'a', name: 'Pune Ballers', shortName: 'PUN', colour: '#1D4ED8' },
      ],
      participants: [
        { participantId: 'bp1', displayName: 'Arjun', teamId: 'h' },
        { participantId: 'bp2', displayName: 'Karan', teamId: 'a' },
      ],
    },
    scoreboard: {
      currentPeriod: 'Q2',
      teams: [
        {
          teamId: 'h',
          name: 'Mumbai Hoops',
          shortName: 'MUM',
          primaryText: '34',
          secondaryText: 'F:4 (BONUS)',
        },
        {
          teamId: 'a',
          name: 'Pune Ballers',
          shortName: 'PUN',
          primaryText: '31',
          secondaryText: 'F:2',
        },
      ],
      clock: { isRunning: true, remainingSeconds: 320 },
      liveDetails: {
        format,
        targetScore: format === '3X3' ? 21 : null,
        teamBonusStatus: {
          h: { fouls: 4, inBonus: true, inPenalty2: false },
          a: { fouls: 2, inBonus: false, inPenalty2: false },
        },
        timeoutsUsed: { h: 1, a: 0 },
      },
    },
    scorecard: {
      sections: [
        {
          periods: [
            { periodNumber: 1, pointsByTeam: { h: 18, a: 16 }, startedAt: '2026-12-03T19:00:00Z' },
          ],
        },
      ],
    },
    timeline: [],
    participantStats: {
      bp1: {
        participantId: 'bp1',
        displayName: 'Arjun',
        teamId: 'h',
        stats: { points: 14, fouls: 2, rebounds: 5, assists: 3 },
      },
    },
    legalActions: {
      depth: 'STANDARD',
      status: 'LIVE',
      availableEvents: [
        { eventType: 'POINTS', labelKey: 'pts', requiredFields: [], optionalFields: [] },
        { eventType: 'FOUL', labelKey: 'f', requiredFields: [], optionalFields: [] },
        { eventType: 'TIMEOUT', labelKey: 'to', requiredFields: [], optionalFields: [] },
        { eventType: 'CLOCK_PAUSED', labelKey: 'p', requiredFields: [], optionalFields: [] },
        { eventType: 'PERIOD_ENDED', labelKey: 'pe', requiredFields: [], optionalFields: [] },
      ],
      blockedEvents: [],
      requiredNext: [],
      warnings: [],
    },
  };
}

function makeKabDetail(): MatchPadDetail {
  return {
    match: {
      _id: 'kab-1',
      venueId: 'v1',
      groundId: 'g1',
      sport: 'KABADDI',
      variant: 'Standard 7s',
      title: 'Mat 1',
      status: 'LIVE',
      scheduledAt: '2026-12-03T19:00:00Z',
      lastSeq: 15,
      revision: 1,
      visibility: 'LINK',
      ruleset: {
        packId: 'KABADDI',
        packVersion: '1.0.0',
        depth: 'QUICK',
        config: { superTackleMinDefenders: 3, halfDurationMinutes: 20 },
      },
      teams: [
        { teamId: 'ka', name: 'Thane Titans', shortName: 'THN', colour: '#0F766E' },
        { teamId: 'kb', name: 'Nashik Raiders', shortName: 'NSK', colour: '#B91C1C' },
      ],
      participants: [
        { participantId: 'kp1', displayName: 'Suraj', teamId: 'ka' },
        { participantId: 'kp2', displayName: 'Deepak', teamId: 'ka' },
        { participantId: 'kp3', displayName: 'Manoj', teamId: 'kb' },
      ],
    },
    scoreboard: {
      currentPeriod: 'HALF_1',
      teams: [
        {
          teamId: 'ka',
          name: 'Thane Titans',
          shortName: 'THN',
          primaryText: '22',
          secondaryText: 'Mat:6',
        },
        {
          teamId: 'kb',
          name: 'Nashik Raiders',
          shortName: 'NSK',
          primaryText: '19',
          secondaryText: 'Mat:3',
        },
      ],
      clock: { remainingSeconds: 640 },
      liveDetails: {
        onMatCount: { ka: 6, kb: 3 },
        outQueue: { ka: ['kp2'], kb: ['kp3'] },
        onMatIds: { ka: ['kp1'], kb: [] },
        yellowSuspended: { ka: [{ playerId: 'kp2', teamId: 'ka', remainingMs: 45_000 }] },
        doOrDieStatus: { ka: { emptyRaidCount: 2, isDoOrDieNext: true } },
        teamCounters: { ka: { raidPoints: 12, tacklePoints: 6, allOutPoints: 4, superTackles: 1 } },
      },
    },
    scorecard: { sections: [] },
    timeline: [],
    participantStats: {},
    legalActions: {
      depth: 'QUICK',
      status: 'LIVE',
      availableEvents: [
        { eventType: 'RAID', labelKey: 'raid', requiredFields: [], optionalFields: [] },
        { eventType: 'TECHNICAL_POINT', labelKey: 'tp', requiredFields: [], optionalFields: [] },
        { eventType: 'CARD', labelKey: 'c', requiredFields: [], optionalFields: [] },
      ],
      blockedEvents: [],
      requiredNext: [],
      warnings: [{ code: 'DO_OR_DIE', messageKey: 'dod', severity: 'danger' }],
    },
  };
}

function makeCustomDetail(): MatchPadDetail {
  return {
    match: {
      _id: 'cp-1',
      venueId: 'v1',
      groundId: 'g1',
      sport: 'CUSTOM_POINTS',
      variant: 'Tug of War',
      title: 'Ground B',
      status: 'LIVE',
      scheduledAt: '2026-12-03T19:00:00Z',
      lastSeq: 3,
      revision: 1,
      visibility: 'LINK',
      ruleset: {
        packId: 'CUSTOM_POINTS',
        packVersion: '1.0.0',
        depth: 'QUICK',
        config: {
          sportName: 'Kho-Kho / Custom',
          clockMode: 'COUNTDOWN',
          pointTypes: [
            { id: 'tag', label: '+1 Tag', value: 1 },
            { id: 'mega', label: '+5 Mega', value: 5 },
          ],
        },
      },
      teams: [
        { teamId: 'ca', name: 'Red Squad', shortName: 'RED', colour: '#B91C1C' },
        { teamId: 'cb', name: 'Blue Squad', shortName: 'BLU', colour: '#1D4ED8' },
      ],
      participants: [],
    },
    scoreboard: {
      currentPeriod: 'PERIOD_1',
      clock: { elapsedSeconds: 30, remainingSeconds: 300 },
      teams: [
        { teamId: 'ca', name: 'Red Squad', shortName: 'RED', primaryText: '6' },
        { teamId: 'cb', name: 'Blue Squad', shortName: 'BLU', primaryText: '5' },
      ],
    },
    scorecard: { sections: [] },
    timeline: [],
    participantStats: {},
    legalActions: {
      depth: 'QUICK',
      status: 'LIVE',
      availableEvents: [
        { eventType: 'SCORE_ADDED', labelKey: 'sa', requiredFields: [], optionalFields: [] },
        { eventType: 'NOTE', labelKey: 'n', requiredFields: [], optionalFields: [] },
      ],
      blockedEvents: [],
      requiredNext: [],
      warnings: [],
    },
  };
}

describe('Group 4: Basketball, Kabaddi, Custom Points & Spectator Preview', () => {
  it('adapts BasketballPad between 3X3 (1/2 pts) and 5V5 (1/2/3 pts) with Bonus badge', () => {
    const sendMock = vi.fn().mockResolvedValue(true);
    const bb3 = makeBbDetail('3X3');

    const { rerender } = render(
      <div>
        {buildBasketballHero(bb3, 'light')}
        <BasketballPad
          detail={bb3}
          scoringTheme="light"
          canInteract={true}
          spectatorPreview={false}
          soundEnabled={false}
          sendEvent={sendMock}
        />
      </div>,
    );

    expect(screen.queryByRole('button', { name: '+3' })).toBeNull();
    fireEvent.click(screen.getAllByRole('button', { name: '+2' })[0]!);
    expect(sendMock).toHaveBeenCalledWith(
      'POINTS',
      expect.objectContaining({ teamId: 'h', points: 2, shotType: 'BEYOND_ARC' }),
    );

    const bb5 = makeBbDetail('5V5');
    rerender(
      <div>
        <BasketballSecondaryPanel detail={bb5} />
        <BasketballPad
          detail={bb5}
          scoringTheme="light"
          canInteract={true}
          spectatorPreview={false}
          soundEnabled={false}
          sendEvent={sendMock}
        />
      </div>,
    );
    expect(screen.getAllByRole('button', { name: '+3' }).length).toBe(2);
    expect(screen.getByText('BONUS')).toBeTruthy();
  });

  it('shows Do-or-Die alert, Super Tackle (+2), and Mat vs FIFO queue in KabaddiPad', () => {
    const sendMock = vi.fn().mockResolvedValue(true);
    const endSusp = vi.fn();
    const kab = makeKabDetail();

    render(
      <div>
        {buildKabaddiHero(kab, 'light')}
        <KabaddiSecondaryPanel detail={kab} canInteract={true} onEndSuspension={endSusp} />
        <KabaddiPad
          detail={kab}
          scoringTheme="light"
          canInteract={true}
          spectatorPreview={false}
          soundEnabled={false}
          sendEvent={sendMock}
        />
      </div>,
    );

    expect(screen.getByText(/DO-OR-DIE RAID/i)).toBeTruthy();
    expect(screen.getByText(/SUPER TACKLE ON/i)).toBeTruthy();
    expect(screen.getByText(/Mat occupancy & revival bench queue/i)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Return to mat/i }));
    expect(endSusp).toHaveBeenCalledWith('ka', 'kp2');

    fireEvent.click(screen.getByRole('button', { name: /Super Tackle \(\+2\)/i }));
    expect(sendMock).toHaveBeenCalledWith('RAID', { raidingTeamId: 'ka', outcome: 'TACKLED' });
  });

  it('renders custom config pointTypes & multipliers in CustomPointsPad', () => {
    const sendMock = vi.fn().mockResolvedValue(true);
    const cp = makeCustomDetail();

    render(
      <div>
        {buildCustomPointsHero(cp, 'light')}
        <CustomPointsSecondaryPanel detail={cp} />
        <CustomPointsPad
          detail={cp}
          scoringTheme="light"
          canInteract={true}
          spectatorPreview={false}
          soundEnabled={false}
          sendEvent={sendMock}
        />
      </div>,
    );

    fireEvent.click(screen.getByRole('button', { name: '2×' }));
    fireEvent.click(screen.getAllByRole('button', { name: /\+5 Mega/i })[0]!);
    expect(sendMock).toHaveBeenCalledWith('SCORE_ADDED', {
      teamId: 'ca',
      pointTypeId: 'mega',
      multiplier: 2,
    });
  });

  it('resolves all 13 sport identifiers from pad-registry and hides controls in Spectator Preview', () => {
    for (const id of [
      'CRICKET',
      'FOOTBALL',
      'HOCKEY',
      'BADMINTON',
      'TABLE_TENNIS',
      'PICKLEBALL',
      'TENNIS',
      'PADEL',
      'VOLLEYBALL',
      'BASKETBALL',
      'BASKETBALL_3X3',
      'KABADDI',
      'CUSTOM_POINTS',
    ]) {
      expect(resolvePadFromRegistry(id).Component.name, id).not.toBe('PendingGroupPad');
    }

    const kab = makeKabDetail();
    render(
      <ScoringPadShell
        detail={kab}
        scoringTheme="light"
        onScoringThemeChange={() => {}}
        spectatorPreview={true}
        onToggleSpectatorPreview={() => {}}
        soundEnabled={false}
        onToggleSound={() => {}}
        lease={{
          isHolder: true,
          holderUserId: 'u1',
          expiresAt: null,
          secondsRemaining: 60,
          claiming: false,
          takeoverRequiredReason: false,
          displacedNotice: null,
        }}
        canCorrect={true}
        canScore={true}
        isOnline={true}
        pendingItem={null}
        ruleError={null}
        onClearRuleError={() => {}}
        staleNotice={null}
        onClearStaleNotice={() => {}}
        redoCandidate={null}
        onRedoUndone={() => {}}
        onClearRedo={() => {}}
        onRetryFailedTap={() => {}}
        onDiscardFailedTap={() => {}}
        onForceTakeover={async () => true}
        onLifecycleAction={async () => true}
        onUndoSingle={async () => true}
        onUndoMultiple={async () => true}
        heroScoreboard={buildKabaddiHero(kab, 'light')}
        secondaryPanel={<KabaddiSecondaryPanel detail={kab} />}
        shortcuts={[]}
      >
        <button type="button">Scorer Only Tap</button>
      </ScoringPadShell>,
    );

    expect(screen.getByTestId('spectator-preview-banner')).toBeTruthy();
    expect(screen.queryByText('Scorer Only Tap')).toBeNull();
  });
});
