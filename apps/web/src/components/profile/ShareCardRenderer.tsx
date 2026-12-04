import React from 'react';
import { getTeamContrastToken } from '@/components/scoring/team-contrast';

export type ShareCardFormat = 'square' | 'story';
export type ShareCardKind = 'performance' | 'result';
export type ShareCardTheme = 'light' | 'dark';
export type ShareCardLang = 'en' | 'hi';

export interface ShareCardRendererProps {
  kind: ShareCardKind;
  format: ShareCardFormat;
  theme: ShareCardTheme;
  lang: ShareCardLang;
  playerName?: string;
  sportLabel: string;
  venueLabel: string;
  dateLabel: string;
  teamA: { name: string; shortName: string; colour: string; score: string };
  teamB: { name: string; shortName: string; colour: string; score: string };
  resultText: string;
  headlineMetric?: string;
  headlineSubtext?: string;
  detailLine?: string;
  highlightNote?: string;
  verifiedLabel: string;
}

export function ShareCardRenderer({
  kind,
  format,
  theme,
  lang,
  playerName = 'Arjun Kulkarni',
  sportLabel,
  venueLabel,
  dateLabel,
  teamA,
  teamB,
  resultText,
  headlineMetric = '68* (31)',
  headlineSubtext = 'SR 219.3 · 6×4, 4×6 · 1/18 (2.0 ov)',
  detailLine = 'Alpha XI 145/4 beat Beta Warriors 141/6 by 4 runs',
  highlightNote,
  verifiedLabel,
}: ShareCardRendererProps) {
  const isStory = format === 'story';
  const isDark = theme === 'dark';
  const isHi = lang === 'hi';
  const width = 1080;
  const height = isStory ? 1920 : 1080;

  const teamTokenA = getTeamContrastToken(teamA.colour, isDark ? 'dark' : 'light');
  const teamTokenB = getTeamContrastToken(teamB.colour, isDark ? 'dark' : 'light');

  const bg = isDark ? '#09111F' : '#F8FAFC';
  const cardSurface = isDark ? '#0F172A' : '#FFFFFF';
  const ink = isDark ? '#F8FAFC' : '#0F172A';
  const muted = isDark ? '#94A3B8' : '#475569';
  const borderCol = isDark ? '#1E293B' : '#CBD5E1';
  const greenHighlight = isDark ? '#22C55E' : '#11833B';

  return (
    <div
      data-testid={`share-card-${kind}-${format}-${theme}-${lang}`}
      lang={lang}
      style={{
        width: `${width}px`,
        height: `${height}px`,
        backgroundColor: bg,
        color: ink,
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        boxSizing: 'border-box',
        padding: isStory ? '160px 72px 180px' : '64px',
        fontFamily: isHi
          ? 'var(--font-devanagari), var(--font-sans), sans-serif'
          : 'var(--font-sans), system-ui, sans-serif',
        lineHeight: isHi ? 1.65 : 1.25,
        position: 'relative',
        overflow: 'hidden',
      }}
    >
      {/* Top Team Colour Accent Strip */}
      <div
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          right: 0,
          height: '20px',
          display: 'flex',
        }}
      >
        <div style={{ flex: 2, backgroundColor: teamTokenA.accentHex }} />
        <div style={{ flex: 1, backgroundColor: teamTokenB.accentHex }} />
      </div>

      {/* Top Metadata Header */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '24px',
          borderBottom: `2px solid ${borderCol}`,
          paddingBottom: '28px',
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div style={{ fontSize: '26px', fontWeight: 700, color: greenHighlight }}>
            TurfHub Scorebook
          </div>
          <div style={{ fontSize: '30px', fontWeight: 700, color: ink }}>{sportLabel}</div>
        </div>
        <div style={{ textAlign: 'right', fontSize: '26px', color: muted, fontWeight: 600 }}>
          {venueLabel}
        </div>
      </div>

      {/* Hero Center Content */}
      <div
        style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          gap: isStory ? '44px' : '28px',
        }}
      >
        {kind === 'performance' ? (
          <>
            <div style={{ display: 'flex', alignItems: 'center', gap: '20px' }}>
              <span
                style={{
                  backgroundColor: teamTokenA.pillBgHex,
                  color: teamTokenA.pillFgHex,
                  border: `2px solid ${teamTokenA.accentHex}`,
                  borderRadius: '14px',
                  padding: '10px 22px',
                  fontSize: '28px',
                  fontWeight: 800,
                }}
              >
                {teamA.shortName}
              </span>
              <span style={{ fontSize: '44px', fontWeight: 800, color: ink }}>{playerName}</span>
            </div>

            <div
              className="scoring-tabular"
              style={{
                fontSize: isStory ? '132px' : '116px',
                fontWeight: 900,
                lineHeight: 1.05,
                color: greenHighlight,
                letterSpacing: '-0.02em',
              }}
            >
              {headlineMetric}
            </div>

            <div
              className="scoring-tabular"
              style={{ fontSize: '36px', fontWeight: 700, color: ink }}
            >
              {headlineSubtext}
            </div>

            <div
              style={{
                backgroundColor: cardSurface,
                border: `2px solid ${borderCol}`,
                borderRadius: '20px',
                padding: '28px 32px',
                fontSize: '30px',
                fontWeight: 600,
                color: muted,
              }}
            >
              {detailLine}
            </div>

            {isStory && highlightNote && (
              <div
                style={{
                  backgroundColor: cardSurface,
                  borderLeft: `8px solid ${teamTokenA.accentHex}`,
                  borderRadius: '14px',
                  padding: '28px 32px',
                  fontSize: '30px',
                  fontWeight: 600,
                  color: ink,
                }}
              >
                {highlightNote}
              </div>
            )}
          </>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '32px' }}>
            {[
              { t: teamA, tok: teamTokenA, highlight: true },
              { t: teamB, tok: teamTokenB, highlight: false },
            ].map(({ t, tok, highlight }, idx) => (
              <div
                key={idx}
                style={{
                  backgroundColor: cardSurface,
                  border: `2px solid ${borderCol}`,
                  borderLeft: `12px solid ${tok.accentHex}`,
                  borderRadius: '20px',
                  padding: '32px 36px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '24px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '20px' }}>
                  <span
                    style={{
                      backgroundColor: tok.pillBgHex,
                      color: tok.pillFgHex,
                      border: `2px solid ${tok.accentHex}`,
                      borderRadius: '12px',
                      padding: '8px 18px',
                      fontSize: '28px',
                      fontWeight: 800,
                    }}
                  >
                    {t.shortName}
                  </span>
                  <span style={{ fontSize: '38px', fontWeight: 800, color: ink }}>{t.name}</span>
                </div>
                <span
                  className="scoring-tabular"
                  style={{
                    fontSize: '64px',
                    fontWeight: 900,
                    color: highlight ? greenHighlight : muted,
                  }}
                >
                  {t.score}
                </span>
              </div>
            ))}

            <div
              style={{
                fontSize: '44px',
                fontWeight: 800,
                color: greenHighlight,
                marginTop: '8px',
              }}
            >
              {resultText}
            </div>
          </div>
        )}
      </div>

      {/* Footer Attribution */}
      <div
        style={{
          borderTop: `2px solid ${borderCol}`,
          paddingTop: '28px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          fontSize: '26px',
          fontWeight: 600,
          color: muted,
        }}
      >
        <span style={{ color: greenHighlight, fontWeight: 700 }}>✓ {verifiedLabel}</span>
        <span>{dateLabel}</span>
      </div>
    </div>
  );
}
