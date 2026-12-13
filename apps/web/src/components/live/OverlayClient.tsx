'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { getTeamContrastToken } from '@/components/scoring/team-contrast';
import type { LiveLang } from './LiveGateCopy';
import {
  buildHeaderPropsFromMatch,
  formatHighlightText,
  type PublicHighlightItem,
  type PublicMatchDto,
  type PublicScoreboardData,
} from './live-match-adapter';

export type OverlayTheme = 'dark' | 'light' | 'glass';
export type OverlayPos = 'bottom' | 'top';

interface OverlayClientProps {
  token: string;
  initialMatch: PublicMatchDto;
  theme?: OverlayTheme;
  pos?: OverlayPos;
  lang?: LiveLang;
  showHighlights?: boolean;
  scale?: number;
}

function getApiBaseUrl(): string {
  const raw = process.env.NEXT_PUBLIC_API_URL || 'https://server.turfhub.lfvs.in/v1';
  return raw.split('/v1')[0]?.replace(/\/+$/, '') || 'https://server.turfhub.lfvs.in';
}

export function OverlayClient({
  token,
  initialMatch,
  theme = 'dark',
  pos = 'bottom',
  lang = 'en',
  showHighlights = true,
  scale = 1,
}: OverlayClientProps) {
  const [match, setMatch] = useState<PublicMatchDto>(initialMatch);
  const [bannerText, setBannerText] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const lastSeqRef = useRef<number>(initialMatch.lastSeq);
  const bannerTimerRef = useRef<number | null>(null);

  // Force true transparent compositor canvas for OBS / vMix CEF browser sources
  useEffect(() => {
    const prevHtmlBg = document.documentElement.style.background;
    const prevBodyBg = document.body.style.background;
    document.documentElement.style.background = 'transparent';
    document.body.style.background = 'transparent';
    return () => {
      document.documentElement.style.background = prevHtmlBg;
      document.body.style.background = prevBodyBg;
    };
  }, []);

  useEffect(() => {
    if (match.status !== 'LIVE' || !match.scoreboard?.clock?.running) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [match.status, match.scoreboard?.clock?.running]);

  useEffect(() => {
    if (token.startsWith('demo-') || typeof EventSource === 'undefined') return;
    const apiBase = getApiBaseUrl();
    const es = new EventSource(`${apiBase}/v1/matches/${encodeURIComponent(token)}/stream`);

    const showTransientHighlight = (hl: PublicHighlightItem) => {
      if (!showHighlights) return;
      const text = formatHighlightText(hl, match, lang);
      if (!text) return;
      setBannerText(text);
      if (bannerTimerRef.current !== null) window.clearTimeout(bannerTimerRef.current);
      bannerTimerRef.current = window.setTimeout(() => setBannerText(null), 5000);
    };

    const handleSsePayload = (evt: MessageEvent) => {
      try {
        const data = JSON.parse(evt.data) as {
          seq?: number;
          scoreboard?: PublicScoreboardData;
          highlights?: PublicHighlightItem[];
        };
        if (typeof data.seq === 'number' && data.seq > lastSeqRef.current) {
          lastSeqRef.current = data.seq;
          fetch(`${apiBase}/v1/matches/${encodeURIComponent(token)}`, { credentials: 'omit' })
            .then(r => (r.ok ? r.json() : null))
            .then(next => {
              if (next) setMatch(next as PublicMatchDto);
            })
            .catch(() => {});
        }
        if (data.scoreboard) {
          setMatch(prev => ({
            ...prev,
            status: data.scoreboard?.status || prev.status,
            scoreboard: data.scoreboard!,
          }));
        }
        if (Array.isArray(data.highlights) && data.highlights[0]) {
          showTransientHighlight(data.highlights[0]);
        }
      } catch {
        // Ignore heartbeat frames
      }
    };

    es.addEventListener('scoreboard', handleSsePayload as EventListener);
    es.addEventListener('match_event', handleSsePayload as EventListener);
    es.onmessage = handleSsePayload;

    return () => {
      es.close();
      if (bannerTimerRef.current !== null) window.clearTimeout(bannerTimerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, lang, showHighlights]);

  const headerProps = useMemo(
    () => buildHeaderPropsFromMatch(match, nowMs, lang),
    [match, nowMs, lang],
  );
  const [t1, t2] = headerProps.teams;
  const tok1 = getTeamContrastToken(t1.colour, theme === 'light' ? 'light' : 'dark');
  const tok2 = getTeamContrastToken(t2.colour, theme === 'light' ? 'light' : 'dark');

  const barSurface =
    theme === 'light'
      ? 'bg-white/95 text-slate-950 border border-slate-300 shadow-lg'
      : theme === 'glass'
        ? 'bg-slate-950/75 text-white border border-white/25 backdrop-blur-md shadow-xl'
        : 'bg-[#0B1220]/95 text-white border border-slate-700/80 shadow-2xl';

  const clampedScale = Math.min(1.5, Math.max(0.75, scale));

  return (
    <div
      data-obs-overlay="true"
      lang={lang}
      className={`fixed inset-0 pointer-events-none flex ${
        pos === 'top' ? 'items-start pt-6' : 'items-end pb-6'
      } justify-center px-6`}
    >
      <div
        className="w-full max-w-5xl flex flex-col items-start gap-2"
        style={{
          transform: `scale(${clampedScale})`,
          transformOrigin: pos === 'top' ? 'top center' : 'bottom center',
        }}
      >
        {bannerText && showHighlights && (
          <div className="scoring-settle inline-flex items-center gap-2 px-4 py-1.5 rounded-xl bg-amber-400 text-slate-950 font-black text-sm shadow-lg">
            <Sparkles className="h-4 w-4 shrink-0" />
            <span>{bannerText}</span>
          </div>
        )}

        <div
          data-testid="obs-lower-third-bar"
          className={`w-full rounded-2xl px-4 py-2.5 flex items-center justify-between gap-4 ${barSurface}`}
        >
          {/* Left: Sport & Status Tag */}
          <div className="flex items-center gap-2.5 shrink-0">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
            <span className="font-mono text-xs font-extrabold tracking-tight uppercase opacity-80">
              {match.sport}
            </span>
          </div>

          {/* Center Score Bug */}
          {headerProps.cricketMeta ? (
            <div className="flex-1 flex items-center justify-between gap-4 min-w-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className="px-2 py-0.5 rounded font-mono text-xs font-black shrink-0"
                  style={{ backgroundColor: tok1.pillBgHex, color: tok1.pillFgHex }}
                >
                  {t1.shortName}
                </span>
                <span className="font-black text-2xl scoring-tabular whitespace-nowrap">
                  {t1.score}
                </span>
                <span className="text-sm font-bold opacity-80 scoring-tabular whitespace-nowrap">
                  {t1.subScore || ''}
                </span>
                <span className="text-xs opacity-70 truncate hidden sm:inline">
                  vs {t2.shortName} ({t2.score})
                </span>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {headerProps.cricketMeta.overBalls.slice(-6).map((b, i) => (
                  <span
                    key={`${i}-${b.label}`}
                    className={`scoring-tabular min-w-[26px] h-6 px-1.5 rounded text-xs font-extrabold inline-flex items-center justify-center ${
                      b.kind === 'wicket'
                        ? 'bg-red-600 text-white'
                        : b.kind === 'boundary'
                          ? 'bg-emerald-500 text-slate-950'
                          : 'bg-white/15'
                    }`}
                  >
                    {b.label}
                  </span>
                ))}
              </div>
            </div>
          ) : (
            <div className="flex-1 flex items-center justify-center gap-4 min-w-0">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="px-2 py-0.5 rounded font-mono text-xs font-black shrink-0"
                  style={{ backgroundColor: tok1.pillBgHex, color: tok1.pillFgHex }}
                >
                  {t1.shortName}
                </span>
                <span className="font-bold text-sm truncate hidden sm:inline">{t1.name}</span>
                <span className="font-black text-2xl scoring-tabular">{t1.score}</span>
              </div>

              <div className="px-3 py-1 rounded-xl bg-white/10 font-mono text-sm font-black scoring-tabular shrink-0">
                {headerProps.clockMeta?.clockFormatted || '00:00'}
              </div>

              <div className="flex items-center gap-2 min-w-0">
                <span className="font-black text-2xl scoring-tabular">{t2.score}</span>
                <span className="font-bold text-sm truncate hidden sm:inline">{t2.name}</span>
                <span
                  className="px-2 py-0.5 rounded font-mono text-xs font-black shrink-0"
                  style={{ backgroundColor: tok2.pillBgHex, color: tok2.pillFgHex }}
                >
                  {t2.shortName}
                </span>
              </div>
            </div>
          )}

          {/* Right Brand Watermark */}
          <div className="hidden md:flex items-center gap-1.5 text-[11px] font-extrabold opacity-75 shrink-0">
            <span>TurfHub</span>
          </div>
        </div>
      </div>
    </div>
  );
}
