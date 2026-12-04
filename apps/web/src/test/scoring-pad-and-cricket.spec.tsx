import React from 'react';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { ScoreboardHeader } from '@/components/scoring/ScoreboardHeader';
import {
  VirtualizedTimeline,
  type VirtualTimelineEvent,
} from '@/components/scoring/VirtualizedTimeline';
import { ScoringPadShell } from '@/components/scoring/ScoringPadShell';
import {
  CricketPad,
  CricketSecondaryPanel,
  buildCricketHero,
} from '@/components/scoring/pads/CricketPad';
import { useScoringController, type MatchPadDetail } from '@/lib/scoring/sync';

const mockApi = vi.hoisted(() => ({
  getOwnerMatch: vi.fn(),
  claimScorerLease: vi.fn(),
  releaseScorerLease: vi.fn(),
  takeoverScorerLease: vi.fn(),
  appendEvent: vi.fn(),
  undoMatch: vi.fn(),
  startMatch: vi.fn(),
  pauseMatch: vi.fn(),
  resumeMatch: vi.fn(),
  endMatch: vi.fn(),
  abandonMatch: vi.fn(),
  getStreamUrl: vi.fn(() => 'http://localhost:4000/v1/matches/stream/tok'),
}));

vi.mock('@/lib/scoring/api', async importOriginal => {
  const actual = await importOriginal<typeof import('@/lib/scoring/api')>();
  return {
    ...actual,
    getScoringApi: () => mockApi,
  };
});

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

function makeCricketDetail(overrides?: {
  depth?: 'QUICK' | 'STANDARD' | 'DETAILED';
  requiredNext?: Array<{
    code: string;
    messageKey: string;
    actionType: string;
    blocking: boolean;
  }>;
}): MatchPadDetail {
  return {
    match: {
      _id: 'match-cri-1',
      venueId: 'v-1',
      groundId: 'g-1',
      sport: 'CRICKET',
      variant: 'Box Cricket 8v8',
      title: 'Friday Floodlight Cup',
      status: 'LIVE',
      scheduledAt: '2026-12-03T18:00:00Z',
      lastSeq: 12,
      revision: 1,
      shareToken: 'share-cri-1',
      visibility: 'LINK',
      ruleset: {
        packId: 'CRICKET',
        packVersion: '1.0.0',
        depth: overrides?.depth ?? 'STANDARD',
        config: {
          oversPerInnings: 8,
          ballsPerOver: 6,
          maxPlayersPerSide: 8,
        },
      },
      teams: [
        { teamId: 't1', name: 'Andheri Strikers', shortName: 'AND', colour: '#0F766E' },
        { teamId: 't2', name: 'Bandra Royals', shortName: 'BAN', colour: '#1D4ED8' },
      ],
      participants: [
        { participantId: 'p1', displayName: 'Arjun M', teamId: 't1' },
        { participantId: 'p2', displayName: 'Kabir R', teamId: 't1' },
        { participantId: 'p3', displayName: 'Vikram D', teamId: 't1' },
        { participantId: 'p4', displayName: 'Rohan S', teamId: 't2' },
        { participantId: 'p5', displayName: 'Dev P', teamId: 't2' },
      ],
    },
    scoreboard: {
      teams: [
        { teamId: 't1', name: 'Andheri Strikers', shortName: 'AND', primaryText: '52/2 (4.2)' },
        { teamId: 't2', name: 'Bandra Royals', shortName: 'BAN', primaryText: 'Yet to bat' },
      ],
      liveDetails: {
        battingTeamId: 't1',
        inningsNumber: 1,
        strikerId: 'p1',
        nonStrikerId: 'p2',
        bowlerId: 'p4',
        runRate: 12.0,
        freeHitPending: false,
      },
    },
    scorecard: {
      sections: [
        {
          inningsNumber: 1,
          battingTeamId: 't1',
          overs: '4.2',
          extras: { total: 4, wides: 2, noBalls: 1, byes: 1, legByes: 0, penalty: 0 },
          recentBalls: [
            { isLegal: true, runsOffBat: 1, totalRunsOnBall: 1 },
            { isLegal: true, runsOffBat: 4, totalRunsOnBall: 4 },
          ],
          batters: [
            {
              participantId: 'p1',
              runs: 28,
              ballsFaced: 14,
              fours: 3,
              sixes: 1,
              status: 'NOT_OUT',
            },
            {
              participantId: 'p2',
              runs: 16,
              ballsFaced: 10,
              fours: 2,
              sixes: 0,
              status: 'NOT_OUT',
            },
          ],
          bowlers: [
            {
              participantId: 'p4',
              overs: '2.2',
              maidens: 0,
              runsConceded: 24,
              wickets: 1,
              economy: 10.29,
            },
          ],
          partnerships: [{ runs: 32, balls: 18 }],
          fallOfWickets: [{ wicketNumber: 1, runs: 20, overBall: '2.1', batterId: 'p3' }],
        },
      ],
    },
    timeline: [
      {
        seq: 12,
        type: 'BALL',
        timestamp: '2026-12-03T18:20:00Z',
        periodOrInnings: '1',
        data: { runsOffBat: 4, extras: null, wicket: null },
      },
    ],
    participantStats: {},
    legalActions: {
      depth: overrides?.depth ?? 'STANDARD',
      status: 'LIVE',
      availableEvents: [
        {
          eventType: 'BALL',
          labelKey: 'scoring.action.ball',
          requiredFields: [],
          optionalFields: [],
        },
        {
          eventType: 'STRIKE_SWAP',
          labelKey: 'scoring.action.strike_swap',
          requiredFields: [],
          optionalFields: [],
        },
        {
          eventType: 'RETIRED_HURT',
          labelKey: 'scoring.action.retired_hurt',
          requiredFields: [],
          optionalFields: [],
        },
      ],
      blockedEvents: [],
      requiredNext: overrides?.requiredNext ?? [],
      warnings: [],
    },
  };
}

function ControllerHarness({
  matchId = 'match-cri-1',
  maxRetryMs = 5000,
  onReady,
}: {
  matchId?: string;
  maxRetryMs?: number;
  onReady?: (ctrl: ReturnType<typeof useScoringController>) => void;
}) {
  const ctrl = useScoringController({
    matchId,
    canScore: true,
    canCorrect: true,
    maxRetryMs,
  });

  React.useEffect(() => {
    onReady?.(ctrl);
  }, [ctrl, onReady]);

  if (!ctrl.detail) {
    return <div>loading</div>;
  }

  return (
    <ScoringPadShell
      detail={ctrl.detail}
      scoringTheme="light"
      onScoringThemeChange={() => {}}
      spectatorPreview={false}
      onToggleSpectatorPreview={() => {}}
      soundEnabled={false}
      onToggleSound={() => {}}
      lease={ctrl.lease}
      canCorrect={true}
      canScore={true}
      isOnline={ctrl.isOnline}
      pendingItem={ctrl.pendingItem}
      ruleError={ctrl.ruleError}
      onClearRuleError={ctrl.clearRuleError}
      staleNotice={ctrl.staleNotice}
      onClearStaleNotice={ctrl.clearStaleNotice}
      redoCandidate={ctrl.redoCandidate}
      onRedoUndone={ctrl.redoUndone}
      onClearRedo={ctrl.clearRedo}
      onRetryFailedTap={ctrl.retryFailedTap}
      onDiscardFailedTap={ctrl.discardFailedTap}
      onForceTakeover={ctrl.forceTakeover}
      onLifecycleAction={ctrl.lifecycleAction}
      onUndoSingle={() => ctrl.undoEvents({ count: 1 })}
      onUndoMultiple={(count, reason) => ctrl.undoEvents({ count, reason })}
      heroScoreboard={buildCricketHero(ctrl.detail, 'light')}
      shortcuts={[]}
    >
      <div>
        <button
          type="button"
          onClick={() => ctrl.sendEvent('BALL', { runsOffBat: 4 })}
          disabled={!ctrl.canInteractWithPad}
        >
          Tap 4
        </button>
        <button
          type="button"
          onClick={() =>
            ctrl.undoEvents({
              count: 1,
              lastOriginalEvent: { type: 'BALL', payload: { runsOffBat: 4 } },
              lastLabel: '4 runs',
            })
          }
        >
          Trigger Undo
        </button>
        {ctrl.pendingItem && <div data-testid="ctrl-pending-status">{ctrl.pendingItem.status}</div>}
      </div>
    </ScoringPadShell>
  );
}

describe('Group 2: Scoring Sync, Lease, Timeline & Cricket Pad', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(window.navigator, 'onLine', {
      configurable: true,
      value: true,
    });
    mockApi.getOwnerMatch.mockResolvedValue(makeCricketDetail());
    mockApi.claimScorerLease.mockResolvedValue({
      holderUserId: 'user-owner-1',
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
      leaseSeconds: 60,
    });
    mockApi.releaseScorerLease.mockResolvedValue({});
  });

  afterEach(() => {
    Object.defineProperty(window.navigator, 'onLine', {
      configurable: true,
      value: true,
    });
  });

  it('reuses identical eventId across transient network retries and prevents double-tap', async () => {
    let latestCtrl!: ReturnType<typeof useScoringController>;
    mockApi.appendEvent
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce({ match: makeCricketDetail().match });

    render(
      <ControllerHarness
        onReady={c => {
          latestCtrl = c;
        }}
      />,
    );
    await waitFor(() => expect(latestCtrl?.canInteractWithPad).toBe(true));

    await act(async () => {
      await latestCtrl.sendEvent('BALL', { runsOffBat: 6 });
    });

    expect(mockApi.appendEvent).toHaveBeenCalledTimes(2);
    const id1 = mockApi.appendEvent.mock.calls[0]![1].eventId;
    const id2 = mockApi.appendEvent.mock.calls[1]![1].eventId;
    expect(id1).toBe(id2);
    expect(id1).toBeTruthy();
  });

  it('locks pad on pending tap and handles manual Retry with SAME eventId after retry timeout', async () => {
    let latestCtrl!: ReturnType<typeof useScoringController>;
    mockApi.appendEvent.mockRejectedValue(new TypeError('Network dropped'));

    render(
      <ControllerHarness
        maxRetryMs={0}
        onReady={c => {
          latestCtrl = c;
        }}
      />,
    );
    await waitFor(() => expect(latestCtrl?.canInteractWithPad).toBe(true));

    await act(async () => {
      await latestCtrl.sendEvent('BALL', { runsOffBat: 2 });
    });

    await waitFor(() => {
      expect(latestCtrl.pendingItem?.status).toBe('failed');
    });
    // Double-tap while pending/failed must be rejected while locked
    let secondAccepted = true;
    await act(async () => {
      secondAccepted = await latestCtrl.sendEvent('BALL', { runsOffBat: 1 });
    });
    expect(secondAccepted).toBe(false);

    mockApi.appendEvent.mockResolvedValueOnce({ match: makeCricketDetail().match });
    const failedEventId = mockApi.appendEvent.mock.calls[0]![1].eventId;

    await act(async () => {
      await latestCtrl.retryFailedTap();
    });

    const retriedCall = mockApi.appendEvent.mock.calls[mockApi.appendEvent.mock.calls.length - 1]!;
    expect(retriedCall[1].eventId).toBe(failedEventId);
    expect(latestCtrl.pendingItem).toBeNull();
  });

  it('catches up cleanly on 409 STALE_SEQ without auto-replaying and displays 422 rule errors', async () => {
    let latestCtrl!: ReturnType<typeof useScoringController>;
    mockApi.appendEvent.mockRejectedValueOnce({ statusCode: 409, code: 'STALE_SEQ' });

    render(
      <ControllerHarness
        onReady={c => {
          latestCtrl = c;
        }}
      />,
    );
    await waitFor(() => expect(latestCtrl?.canInteractWithPad).toBe(true));

    await act(async () => {
      await latestCtrl.sendEvent('BALL', { runsOffBat: 4 });
    });

    expect(mockApi.appendEvent).toHaveBeenCalledTimes(1); // NEVER auto-replays on 409
    expect(latestCtrl.staleNotice).toMatch(/Scoreboard refreshed/i);

    mockApi.appendEvent.mockRejectedValueOnce({
      statusCode: 422,
      code: 'RULE_VIOLATION',
      message: 'A new batter must be selected before the next ball',
    });

    await act(async () => {
      await latestCtrl.sendEvent('BALL', { runsOffBat: 1 });
    });
    expect(latestCtrl.ruleError?.message).toMatch(/new batter/i);
  });

  it('disables scoring and shows exact online-only offline banner when offline', async () => {
    let latestCtrl!: ReturnType<typeof useScoringController>;
    render(
      <ControllerHarness
        onReady={c => {
          latestCtrl = c;
        }}
      />,
    );
    await waitFor(() => expect(latestCtrl?.canInteractWithPad).toBe(true));

    act(() => {
      Object.defineProperty(window.navigator, 'onLine', { configurable: true, value: false });
      window.dispatchEvent(new Event('offline'));
    });

    await waitFor(() => expect(latestCtrl.isOnline).toBe(false));
    expect(latestCtrl.canInteractWithPad).toBe(false);
    expect(screen.getByText(/You're offline\. Your last tap is safe and will retry/i)).toBeTruthy();
  });

  it('handles lease held conflict and force takeover, plus undo and redo with a new eventId', async () => {
    mockApi.claimScorerLease.mockRejectedValueOnce({
      statusCode: 409,
      code: 'SCORER_LEASE_HELD',
      details: {
        holderUserId: 'other-manager',
        expiresAt: new Date(Date.now() + 45_000).toISOString(),
      },
    });
    mockApi.takeoverScorerLease.mockResolvedValueOnce({
      lease: {
        holderUserId: 'user-owner-1',
        expiresAt: new Date(Date.now() + 60_000).toISOString(),
        leaseSeconds: 60,
      },
    });
    mockApi.undoMatch.mockResolvedValueOnce({});
    mockApi.appendEvent.mockResolvedValue({ match: makeCricketDetail().match });

    let latestCtrl!: ReturnType<typeof useScoringController>;
    render(
      <ControllerHarness
        onReady={c => {
          latestCtrl = c;
        }}
      />,
    );

    await waitFor(() => expect(mockApi.claimScorerLease).toHaveBeenCalled());
    expect(latestCtrl.lease.isHolder).toBe(false);
    expect(latestCtrl.canInteractWithPad).toBe(false);

    await act(async () => {
      await latestCtrl.forceTakeover('Counter shift handover');
    });
    expect(latestCtrl.lease.isHolder).toBe(true);
    expect(mockApi.takeoverScorerLease).toHaveBeenCalledWith('match-cri-1', {
      reason: 'Counter shift handover',
    });

    // Undo and Redo -> must create brand-new eventId
    await act(async () => {
      await latestCtrl.sendEvent('BALL', { runsOffBat: 4 });
    });
    const originalId = mockApi.appendEvent.mock.calls[0]![1].eventId;

    await act(async () => {
      await latestCtrl.undoEvents({
        count: 1,
        lastOriginalEvent: { type: 'BALL', payload: { runsOffBat: 4 } },
        lastLabel: '4 runs',
      });
    });
    expect(mockApi.undoMatch).toHaveBeenCalled();
    expect(latestCtrl.redoCandidate?.label).toBe('4 runs');

    await act(async () => {
      await latestCtrl.redoUndone();
    });
    const redoneId = mockApi.appendEvent.mock.calls[1]![1].eventId;
    expect(redoneId).not.toBe(originalId);
  });

  it('respects QUICK vs STANDARD depth in CricketPad and skips keyboard shortcuts while typing', async () => {
    const quickDetail = makeCricketDetail({ depth: 'QUICK' });
    const sendMock = vi.fn().mockResolvedValue(true);

    const { unmount } = render(
      <div>
        <CricketSecondaryPanel detail={quickDetail} />
        <CricketPad
          detail={quickDetail}
          scoringTheme="light"
          canInteract={true}
          spectatorPreview={false}
          soundEnabled={false}
          sendEvent={sendMock}
        />
      </div>,
    );

    expect(screen.queryByText(/Active on crease/i)).toBeNull();
    expect(screen.getByRole('button', { name: /Add 4 runs/i })).toBeTruthy();
    unmount();

    const stdDetail = makeCricketDetail({
      depth: 'STANDARD',
      requiredNext: [
        {
          code: 'SELECT_NEW_BATTER',
          messageKey: 'scoring.next.select_batter',
          actionType: 'BATTER_SELECTED',
          blocking: true,
        },
      ],
    });
    render(
      <div>
        <input aria-label="Search player" />
        <CricketSecondaryPanel detail={stdDetail} />
        <CricketPad
          detail={stdDetail}
          scoringTheme="light"
          canInteract={true}
          spectatorPreview={false}
          soundEnabled={false}
          sendEvent={sendMock}
        />
      </div>,
    );

    expect(screen.getByText(/Active on crease/i)).toBeTruthy();
    expect(screen.getByRole('button', { name: /Select batter/i })).toBeTruthy();

    // Pressing '4' while focused inside <input> must NOT fire BALL event
    const input = screen.getByLabelText('Search player');
    fireEvent.keyDown(input, { key: '4' });
    expect(sendMock).not.toHaveBeenCalled();

    // Pressing '4' outside inputs fires BALL 4 runs
    fireEvent.keyDown(document.body, { key: '4' });
    expect(sendMock).toHaveBeenCalledWith('BALL', { runsOffBat: 4, boundary: true });
  });

  it('windows 650+ timeline events into a small DOM slice inside VirtualizedTimeline', () => {
    const events: VirtualTimelineEvent[] = Array.from({ length: 650 }, (_, idx) => ({
      seq: idx + 1,
      type: 'BALL',
      timestamp: '2026-12-03T18:00:00Z',
      data: { runsOffBat: idx % 7 },
    }));

    const { container } = render(<VirtualizedTimeline events={events} containerHeight={360} />);

    const renderedRows = container.querySelectorAll('[data-timeline-seq]');
    expect(renderedRows.length).toBeLessThan(25);
    expect(renderedRows.length).toBeGreaterThan(4);
    // Newest event (#650) renders first
    expect(renderedRows[0]?.getAttribute('data-timeline-seq')).toBe('650');
  });

  it('renders standalone ScoreboardHeader at largeDisplay & spectatorMode across all themes', () => {
    for (const theme of ['light', 'dark', 'sunlight'] as const) {
      const { unmount } = render(
        <ScoreboardHeader
          sport="CRICKET"
          variantLabel="T20 Box"
          venueName="TurfHub Arena"
          groundName="Pitch A"
          depth="STANDARD"
          status="LIVE"
          theme={theme}
          lang="en"
          spectatorMode
          largeDisplay
          teams={[
            { shortName: 'AND', name: 'Andheri Strikers', score: '112/3', active: true },
            { shortName: 'BAN', name: 'Bandra Royals', score: '108/6' },
          ]}
        />,
      );
      expect(screen.getByTestId('scoreboard-hero').getAttribute('data-spectator')).toBe('true');
      expect(screen.getAllByText('112/3').length).toBeGreaterThan(0);
      unmount();
    }
  });
});
