import React from 'react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { LivePublicMatchClient } from '@/components/live/LivePublicMatchClient';
import { OverlayClient } from '@/components/live/OverlayClient';
import { OverlayUrlBuilder, buildStreamOverlayUrl } from '@/components/live/OverlayUrlBuilder';
import type { PublicMatchDto } from '@/components/live/live-match-adapter';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), back: vi.fn() }),
  usePathname: () => '/m/test-token',
}));

vi.mock('@/lib/auth/auth-context', () => ({
  useAuth: () => ({ user: null }),
}));

const SAMPLE_MATCH: PublicMatchDto = {
  id: 'm-123',
  sport: 'CRICKET',
  variant: 'box_cricket',
  depth: 'STANDARD',
  status: 'LIVE',
  scheduledAt: '2026-12-03T18:00:00.000Z',
  venue: { venueName: 'Apex Arena', city: 'Bengaluru' },
  teams: [
    { teamId: 't1', name: 'Alpha XI', shortName: 'ALP', colour: '#15803D' },
    { teamId: 't2', name: 'Beta Warriors', shortName: 'BET', colour: '#B45309' },
  ],
  participants: [{ participantId: 'p1', displayName: 'Arjun K.', teamId: 't1', isMinor: true }],
  lastSeq: 12,
  maxSeq: 12,
  stateVersion: 1,
  revision: 1,
  scoreboard: {
    matchId: 'm-123',
    sport: 'CRICKET',
    depth: 'STANDARD',
    status: 'LIVE',
    seq: 12,
    stateVersion: 1,
    teams: [
      {
        teamId: 't1',
        name: 'Alpha XI',
        shortName: 'ALP',
        colour: '#15803D',
        score: 72,
        primaryText: '72/2',
        secondaryText: '4.3/8 ov',
      },
      {
        teamId: 't2',
        name: 'Beta Warriors',
        shortName: 'BET',
        colour: '#B45309',
        score: 90,
        primaryText: '90/5',
      },
    ],
    liveDetails: {
      inningsNumber: 2,
      battingTeamId: 't1',
      runRate: 16.0,
      requiredRunRate: 9.5,
      target: 91,
    },
  },
  scorecard: { sections: [] },
  timeline: [
    {
      seq: 12,
      type: 'BOUNDARY',
      timestamp: '2026-12-03T18:10:00.000Z',
      data: { overBall: '4.3', runsOffBat: 6 },
      message: {
        key: 'scoring.timeline.cricket.boundary',
        params: { overBall: '4.3', runsOffBat: 6 },
      },
    },
  ],
  highlights: [
    {
      seq: 12,
      kind: 'BOUNDARY_SIX',
      priority: 2,
      message: { key: 'scoring.highlight.six', params: {} },
    },
  ],
  participantStats: {},
};

describe('S4 Web Live, Overlay & Stream Builder Components', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('renders LivePublicMatchClient with Data Saver, En/Hi switcher, Highlight Banner, and Replay Scrubber', async () => {
    render(<LivePublicMatchClient token="m-123" initialMatch={SAMPLE_MATCH} />);

    expect(screen.getByTestId('scoreboard-hero')).toBeInTheDocument();
    expect(screen.getByTestId('live-highlight-banner')).toHaveTextContent('SIX!');

    // Dismiss highlight banner
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss highlight' }));
    expect(screen.queryByTestId('live-highlight-banner')).not.toBeInTheDocument();

    // Switch Data Saver ON
    const dsBtn = screen.getByRole('button', { name: /Data saver/i });
    fireEvent.click(dsBtn);
    expect(dsBtn).toHaveAttribute('aria-pressed', 'true');

    // Switch to Hindi
    fireEvent.click(screen.getByRole('button', { name: /हिं/ }));
    expect(screen.getByText(/टर्फहब लाइव/)).toBeInTheDocument();

    // Expand replay scrubber & scrub sequence
    fireEvent.click(screen.getByRole('button', { name: /मैच रीप्ले|Replay timeline/i }));
    const slider = screen.getByRole('slider');
    fireEvent.change(slider, { target: { value: '6' } });
    expect(slider).toHaveValue('6');
  });

  it('renders transparent OBS OverlayClient lower-third bar', () => {
    render(<OverlayClient token="m-123" initialMatch={SAMPLE_MATCH} theme="glass" pos="bottom" />);
    const bar = screen.getByTestId('obs-lower-third-bar');
    expect(bar).toHaveTextContent('72/2');
    expect(bar).toHaveTextContent('ALP');
    expect(document.documentElement.style.background).toBe('transparent');
  });

  it('builds valid parameterized OBS stream overlay URLs in OverlayUrlBuilder', () => {
    const built = buildStreamOverlayUrl('tok-99', {
      theme: 'light',
      pos: 'top',
      lang: 'hi',
      highlights: false,
    });
    expect(built).toContain('/overlay/tok-99?theme=light&pos=top&lang=hi&highlights=0');

    render(<OverlayUrlBuilder shareTokenOrId="tok-99" />);
    expect((screen.getByLabelText('OBS Overlay URL') as HTMLInputElement).value).toContain(
      '/overlay/tok-99?theme=dark&pos=bottom&lang=en&highlights=1',
    );
  });
});
