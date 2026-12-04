import React from 'react';
import type { Metadata } from 'next';
import { createScoringApi } from '@turfhub/api-client';
import {
  DESIGN_GATE_CRICKET,
  DESIGN_GATE_FOOTBALL,
} from '@/components/scoring/design-gate-fixtures';
import { OverlayClient, type OverlayPos, type OverlayTheme } from '@/components/live/OverlayClient';
import type { LiveLang } from '@/components/live/LiveGateCopy';
import type { PublicMatchDto } from '@/components/live/live-match-adapter';
import { getServerApiClient } from '@/lib/api/server';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Stream Broadcast Overlay | TurfHub',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

function buildDemoMatchForOverlay(token: string): PublicMatchDto | null {
  if (token === 'demo-cricket' || token === 'cricket') {
    const c = DESIGN_GATE_CRICKET;
    return {
      id: 'demo-cricket',
      sport: 'CRICKET',
      variant: 'box_cricket',
      depth: c.depth,
      status: 'LIVE',
      scheduledAt: '2026-12-03T18:00:00.000Z',
      venue: { venueName: c.venueName, city: 'Bengaluru' },
      teams: [c.battingTeam, c.bowlingTeam],
      participants: [],
      lastSeq: 42,
      stateVersion: 1,
      revision: 1,
      scoreboard: {
        matchId: 'demo-cricket',
        sport: 'CRICKET',
        status: 'LIVE',
        seq: 42,
        stateVersion: 1,
        teams: [
          {
            teamId: 't1',
            name: c.battingTeam.name,
            shortName: c.battingTeam.shortName,
            colour: c.battingTeam.colour,
            score: c.runs,
            primaryText: `${c.runs}/${c.wickets}`,
            secondaryText: `${c.oversText}/${c.maxOvers} ov`,
          },
          {
            teamId: 't2',
            name: c.bowlingTeam.name,
            shortName: c.bowlingTeam.shortName,
            colour: c.bowlingTeam.colour,
            score: c.target - 1,
            primaryText: `${c.target - 1}/6`,
          },
        ],
        liveDetails: {
          inningsNumber: 2,
          battingTeamId: 't1',
          runRate: Number(c.crr),
          requiredRunRate: Number(c.rrr),
          target: c.target,
        },
      },
      scorecard: {
        sections: [
          {
            inningsNumber: 2,
            recentBalls: c.overBalls.map(b => ({
              runsOffBat:
                b.kind === 'boundary' ? Number(b.label) : b.kind === 'run' ? Number(b.label) : 0,
              isWicket: b.kind === 'wicket',
              extraType: b.label.startsWith('Wd')
                ? 'wide'
                : b.label.startsWith('Nb')
                  ? 'noball'
                  : undefined,
              totalRuns: b.kind === 'dot' ? 0 : 1,
            })),
          },
        ],
      },
      timeline: [],
      participantStats: {},
    };
  }

  if (token === 'demo-football' || token === 'football') {
    const f = DESIGN_GATE_FOOTBALL;
    return {
      id: 'demo-football',
      sport: 'FOOTBALL',
      variant: '5-a-side',
      depth: f.depth,
      status: 'LIVE',
      scheduledAt: '2026-12-03T18:00:00.000Z',
      venue: { venueName: f.venueName, city: 'Bengaluru' },
      teams: [f.home, f.away],
      participants: [],
      lastSeq: 18,
      stateVersion: 1,
      revision: 1,
      scoreboard: {
        matchId: 'demo-football',
        sport: 'FOOTBALL',
        status: 'LIVE',
        seq: 18,
        stateVersion: 1,
        teams: [
          {
            teamId: 'h',
            name: f.home.name,
            shortName: f.home.shortName,
            colour: f.home.colour,
            score: f.home.score,
            primaryText: String(f.home.score),
          },
          {
            teamId: 'a',
            name: f.away.name,
            shortName: f.away.shortName,
            colour: f.away.colour,
            score: f.away.score,
            primaryText: String(f.away.score),
          },
        ],
        clock: { formatted: '14:22', elapsedSeconds: 862, running: true },
        liveDetails: { stoppageMinutes: f.stoppageMinutes },
      },
      scorecard: { sections: [] },
      timeline: [],
      participantStats: {},
    };
  }

  return null;
}

export default async function StreamOverlayPage({
  params,
  searchParams,
}: {
  params: { token: string };
  searchParams?: {
    theme?: string;
    pos?: string;
    lang?: string;
    highlights?: string;
    scale?: string;
  };
}) {
  const token = params.token || '';
  const theme: OverlayTheme =
    searchParams?.theme === 'light' ? 'light' : searchParams?.theme === 'glass' ? 'glass' : 'dark';
  const pos: OverlayPos = searchParams?.pos === 'top' ? 'top' : 'bottom';
  const lang: LiveLang = searchParams?.lang === 'hi' ? 'hi' : 'en';
  const showHighlights = searchParams?.highlights !== '0';
  const scale = searchParams?.scale ? Number(searchParams.scale) || 1 : 1;

  let match = buildDemoMatchForOverlay(token);
  if (!match) {
    try {
      const api = createScoringApi(getServerApiClient());
      match = (await api.getPublicMatch(token)) as PublicMatchDto;
    } catch {
      match = null;
    }
  }

  if (!match) {
    return null;
  }

  return (
    <OverlayClient
      token={token}
      initialMatch={match}
      theme={theme}
      pos={pos}
      lang={lang}
      showHighlights={showHighlights}
      scale={scale}
    />
  );
}
