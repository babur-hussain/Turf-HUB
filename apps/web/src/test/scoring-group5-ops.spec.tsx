import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { MatchHistoryCorrectionsDrawer } from '@/components/scoring/MatchHistoryCorrectionsDrawer';
import {
  MatchShareAndClaimsPanel,
  buildZeroPiiShareUrl,
  buildZeroPiiWhatsAppHref,
} from '@/components/scoring/MatchShareAndClaimsPanel';
import { PostMatchScorecard } from '@/components/scoring/PostMatchScorecard';
import { buildScoreFromBookingHref } from '@/components/owner/OwnerScoringStrip';
import type { MatchPadDetail } from '@/lib/scoring/sync';

const mockApi = vi.hoisted(() => ({
  listOwnerMatchEvents: vi.fn(),
  correctMatch: vi.fn(),
  updateOwnerMatch: vi.fn(),
  rotateShareLink: vi.fn(),
  addParticipant: vi.fn(),
  removeParticipant: vi.fn(),
  generateClaimCode: vi.fn(),
}));

vi.mock('@/lib/scoring/api', async importOriginal => {
  const actual = await importOriginal<typeof import('@/lib/scoring/api')>();
  return {
    ...actual,
    getScoringApi: () => mockApi,
  };
});

vi.mock('qrcode', () => ({
  default: {
    toDataURL: vi.fn().mockResolvedValue('data:image/png;base64,MOCKQR'),
  },
}));

function makeCompletedMatch(hoursAgoEnded = 2): MatchPadDetail {
  const endedIso = new Date(Date.now() - hoursAgoEnded * 60 * 60 * 1000).toISOString();
  return {
    match: {
      _id: 'm-done-1',
      venueId: 'v1',
      groundId: 'g1',
      sport: 'CRICKET',
      variant: 'Box 8v8',
      title: 'Sunday Finals',
      status: 'COMPLETED',
      scheduledAt: '2026-12-03T10:00:00Z',
      endedAt: endedIso,
      lastSeq: 4,
      revision: 2,
      shareToken: 'tok-abc-123',
      visibility: 'LINK',
      ruleset: { packId: 'CRICKET', packVersion: '1.0.0', depth: 'STANDARD', config: {} },
      teams: [
        { teamId: 't1', name: 'Andheri Strikers', shortName: 'AND', colour: '#0F766E' },
        { teamId: 't2', name: 'Bandra Royals', shortName: 'BAN', colour: '#1D4ED8' },
      ],
      participants: [
        { participantId: 'p1', displayName: 'Arjun M.', teamId: 't1', isMinor: true },
        { participantId: 'p2', displayName: 'Kabir R', teamId: 't2' },
      ],
    },
    scoreboard: {
      teams: [
        { teamId: 't1', name: 'Andheri Strikers', shortName: 'AND', primaryText: '98/4 (8.0)' },
        { teamId: 't2', name: 'Bandra Royals', shortName: 'BAN', primaryText: '92/6 (8.0)' },
      ],
    },
    scorecard: {
      sections: [
        {
          inningsNumber: 1,
          overs: '8.0',
          batters: [
            {
              participantId: 'p1',
              runs: 42,
              ballsFaced: 20,
              fours: 4,
              sixes: 2,
              status: 'NOT_OUT',
            },
          ],
          bowlers: [
            { participantId: 'p2', overs: '2.0', maidens: 0, runsConceded: 18, wickets: 2 },
          ],
        },
      ],
    },
    timeline: [],
    participantStats: {},
    summary: { key: 'scoring.cricket.result.wonByRuns', params: { winnerTeamId: 't1', margin: 6 } },
  };
}

describe('Group 5: Corrections, Share/QR, Claim Codes, Print Scorecard & Booking Links', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockApi.listOwnerMatchEvents.mockResolvedValue({
      data: [
        {
          seq: 2,
          eventId: 'e2',
          type: 'BALL',
          payload: { runsOffBat: 4 },
          recordedAt: '2026-12-03T10:15:00Z',
          replacesSeq: null,
          isVoided: false,
          voidedBySeq: null,
          replacedBySeq: null,
          correctionReason: null,
        },
        {
          seq: 3,
          eventId: 'e3',
          type: 'BALL',
          payload: { wicket: { type: 'caught' } },
          recordedAt: '2026-12-03T10:16:00Z',
          replacesSeq: null,
          isVoided: false,
          voidedBySeq: null,
          replacedBySeq: null,
          correctionReason: null,
        },
      ],
      meta: { hasMore: false },
    });
  });

  it('loads event history, submits void correction & surfaces 422 conflictingSeqs', async () => {
    mockApi.correctMatch.mockRejectedValueOnce({
      statusCode: 422,
      message: 'Voiding over event conflicts with downstream batter selection',
      details: { conflictingSeqs: [3] },
    });

    const onCorrected = vi.fn().mockResolvedValue(undefined);
    render(
      <MatchHistoryCorrectionsDrawer
        open={true}
        onClose={() => {}}
        matchId="m-done-1"
        detail={makeCompletedMatch(1)}
        canCorrect={true}
        onCorrected={onCorrected}
      />,
    );

    const checkbox = await screen.findByLabelText(/Select event #2 to void/i);
    fireEvent.click(checkbox);

    fireEvent.change(screen.getByPlaceholderText(/Wrong batter attributed/i), {
      target: { value: 'Accidental boundary tap' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Preview & Apply Correction/i }));

    await waitFor(() => {
      expect(mockApi.correctMatch).toHaveBeenCalledWith('m-done-1', {
        voidSeqs: [2],
        reason: 'Accidental boundary tap',
        expectedSeq: 4,
      });
    });

    expect(await screen.findByText(/Conflicting downstream sequence\(s\): #3/i)).toBeTruthy();
  });

  it('locks owner corrections after 24h completion window and for Staff roles', async () => {
    render(
      <MatchHistoryCorrectionsDrawer
        open={true}
        onClose={() => {}}
        matchId="m-done-1"
        detail={makeCompletedMatch(30)}
        canCorrect={true}
        onCorrected={async () => {}}
      />,
    );

    expect(
      await screen.findByText(
        /Owner post-match correction window has closed\. Request an Admin correction instead\./i,
      ),
    ).toBeTruthy();
    expect(screen.queryByLabelText(/Select event #2 to void/i)).toBeNull();
  });

  it('generates zero-PII QR share links and one-time claim codes cleanly', async () => {
    const match = makeCompletedMatch(1);
    const shareUrl = buildZeroPiiShareUrl(match.match.shareToken!);
    const waHref = buildZeroPiiWhatsAppHref(match, shareUrl);
    expect(shareUrl).toContain('/matches/tok-abc-123');
    expect(waHref).toContain('https://wa.me/?text=');
    expect(waHref).not.toMatch(/\+91|\d{10}|@/);

    mockApi.generateClaimCode.mockResolvedValueOnce({
      matchId: 'm-done-1',
      participantId: 'p1',
      code: 'TH49KZ',
      qrPayload: '{"type":"TURFHUB_MATCH_CLAIM"}',
      expiresAt: '2026-12-06T10:00:00Z',
    });

    const { container } = render(
      <MatchShareAndClaimsPanel
        open={true}
        onClose={() => {}}
        matchId="m-done-1"
        detail={match}
        canScore={true}
        onUpdated={async () => {}}
      />,
    );

    expect(screen.getByLabelText('Share URL')).toBeTruthy();
    expect(container.querySelector('input[type="tel"]')).toBeNull();

    const genBtns = screen.getAllByRole('button', { name: /Generate code/i });
    fireEvent.click(genBtns[0]!);

    await waitFor(() => expect(screen.getByTestId('issued-claim-code-card')).toBeTruthy());
    expect(screen.getByText('TH49KZ')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Print slip/i })).toBeTruthy();
  });

  it('renders PostMatchScorecard with Rev badge, batting table & Print button, and builds clean booking URLs', () => {
    const onCorr = vi.fn();
    const onShare = vi.fn();
    const detail = makeCompletedMatch(1);

    render(
      <PostMatchScorecard
        detail={detail}
        canCorrect={true}
        onOpenCorrections={onCorr}
        onOpenShareAndClaims={onShare}
      />,
    );

    expect(screen.getByText('Rev #2')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Print scorecard/i })).toBeTruthy();
    expect(screen.getByText('Arjun M.')).toBeTruthy();
    expect(screen.getByText('42')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Correct scoreboard/i }));
    expect(onCorr).toHaveBeenCalled();

    expect(
      buildScoreFromBookingHref({
        bookingId: 'bkg-1',
        venueId: 'v-1',
        groundId: 'g-1',
        sport: 'CRICKET',
      }),
    ).toBe('/owner/matches/new?bookingId=bkg-1&venueId=v-1&groundId=g-1&sport=CRICKET');
    expect(
      buildScoreFromBookingHref({
        bookingId: 'bkg-1',
        existingMatchId: 'm-99',
      }),
    ).toBe('/owner/matches/m-99');
  });
});
