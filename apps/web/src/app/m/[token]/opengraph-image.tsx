import { ImageResponse } from 'next/og';
import {
  DESIGN_GATE_CRICKET,
  DESIGN_GATE_FOOTBALL,
} from '@/components/scoring/design-gate-fixtures';

export const alt = 'TurfHub Live Match Scoreboard';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

interface OgTeamLine {
  shortName?: string;
  name?: string;
  primaryText?: string;
  score?: unknown;
}

interface OgMatchPayload {
  sport?: string;
  status?: string;
  venue?: { venueName?: string; city?: string };
  teams?: OgTeamLine[];
  scoreboard?: {
    teams?: OgTeamLine[];
    currentPeriod?: string;
  };
}

async function loadDevanagariFont(): Promise<ArrayBuffer | undefined> {
  try {
    const res = await fetch(
      'https://fonts.gstatic.com/s/notosansdevanagari/v26/TuGoUUFzXI5FBtUq5a8bnKIOdTwQNO_W3l4B8w.ttf',
      { signal: AbortSignal.timeout(1500) },
    );
    if (res.ok) return await res.arrayBuffer();
  } catch {
    // Fallback cleanly to default runtime font when offline/CI sandbox
  }
  return undefined;
}

async function fetchPublicMatchForOg(token: string): Promise<OgMatchPayload | null> {
  if (token === 'demo-cricket' || token === 'cricket') {
    const c = DESIGN_GATE_CRICKET;
    return {
      sport: 'CRICKET',
      status: 'LIVE',
      venue: { venueName: c.venueName, city: 'Bengaluru' },
      scoreboard: {
        teams: [
          {
            shortName: c.battingTeam.shortName,
            name: c.battingTeam.name,
            primaryText: `${c.runs}/${c.wickets} (${c.oversText})`,
          },
          {
            shortName: c.bowlingTeam.shortName,
            name: c.bowlingTeam.name,
            primaryText: `${c.target - 1}/6`,
          },
        ],
      },
    };
  }
  if (token === 'demo-football' || token === 'football') {
    const f = DESIGN_GATE_FOOTBALL;
    return {
      sport: 'FOOTBALL',
      status: 'LIVE',
      venue: { venueName: f.venueName, city: 'Bengaluru' },
      scoreboard: {
        teams: [
          { shortName: f.home.shortName, name: f.home.name, primaryText: String(f.home.score) },
          { shortName: f.away.shortName, name: f.away.name, primaryText: String(f.away.score) },
        ],
      },
    };
  }

  try {
    const base =
      process.env.INTERNAL_API_URL || process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/v1';
    const clean = base.replace(/\/+$/, '');
    const url = `${clean.endsWith('/v1') ? clean : `${clean}/v1`}/matches/${encodeURIComponent(token)}`;
    const res = await fetch(url, {
      cache: 'no-store',
      signal: AbortSignal.timeout(2000),
    });
    if (!res.ok) return null;
    return (await res.json()) as OgMatchPayload;
  } catch {
    return null;
  }
}

export default async function Image({ params }: { params: { token: string } }) {
  const [match, devFont] = await Promise.all([
    fetchPublicMatchForOg(params.token),
    loadDevanagariFont(),
  ]);

  const t1 = match?.scoreboard?.teams?.[0] || match?.teams?.[0];
  const t2 = match?.scoreboard?.teams?.[1] || match?.teams?.[1];
  const t1Score = t1?.primaryText ?? (t1?.score !== undefined ? String(t1.score) : '—');
  const t2Score = t2?.primaryText ?? (t2?.score !== undefined ? String(t2.score) : '—');

  return new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        backgroundColor: '#0B1220',
        color: '#FFFFFF',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        padding: '56px 64px',
        fontFamily: devFont ? 'NotoSansDevanagari, sans-serif' : 'sans-serif',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ fontSize: 30, fontWeight: 800, color: '#34D399' }}>TURFHUB LIVE</div>
        <div
          style={{
            fontSize: 22,
            fontWeight: 700,
            padding: '8px 20px',
            borderRadius: 999,
            backgroundColor: 'rgba(16,185,129,0.2)',
            color: '#6EE7B7',
          }}
        >
          {match?.sport || 'MATCH'} · {match?.status || 'LIVE'}
        </div>
      </div>

      {match && t1 && t2 ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 28 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <div style={{ fontSize: 52, fontWeight: 800 }}>
              {t1.name || t1.shortName || 'Team 1'}
            </div>
            <div style={{ fontSize: 72, fontWeight: 900 }}>{t1Score}</div>
          </div>
          <div
            style={{
              width: '100%',
              height: 2,
              backgroundColor: 'rgba(255,255,255,0.14)',
              display: 'flex',
            }}
          />
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <div style={{ fontSize: 44, fontWeight: 700, color: '#CBD5E1' }}>
              {t2.name || t2.shortName || 'Team 2'}
            </div>
            <div style={{ fontSize: 56, fontWeight: 800, color: '#CBD5E1' }}>{t2Score}</div>
          </div>
        </div>
      ) : (
        <div style={{ fontSize: 56, fontWeight: 900 }}>Live Match Scoreboard</div>
      )}

      <div
        style={{ display: 'flex', justifyContent: 'space-between', fontSize: 24, color: '#94A3B8' }}
      >
        <span>{match?.venue?.venueName || 'TurfHub Arena'}</span>
        <span>Live Scorecard · Replay · Highlights</span>
      </div>
    </div>,
    {
      ...size,
      fonts: devFont
        ? [{ name: 'NotoSansDevanagari', data: devFont, style: 'normal', weight: 700 }]
        : undefined,
    },
  );
}
