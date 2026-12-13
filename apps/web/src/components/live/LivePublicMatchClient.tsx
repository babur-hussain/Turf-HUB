'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Bell,
  Copy,
  ExternalLink,
  History,
  Languages,
  Moon,
  Radio,
  RotateCcw,
  Sun,
  SunMedium,
  Wifi,
} from 'lucide-react';
import { ScoreboardHeader } from '@/components/scoring/ScoreboardHeader';
import { useAuth } from '@/lib/auth/auth-context';
import { getBrowserApiClient } from '@/lib/api/browser';
import { formatEngineMessage } from '@/lib/scoring/message-catalog';
import { LIVE_COPY, type LiveLang, type LiveTheme } from './LiveGateCopy';
import { HighlightBanner } from './HighlightBanner';
import {
  buildHeaderPropsFromMatch,
  buildLookupsFromPublicMatch,
  formatHighlightText,
  toScoringTheme,
  type PublicHighlightItem,
  type PublicMatchDto,
  type PublicScoreboardData,
} from './live-match-adapter';

interface LivePublicMatchClientProps {
  token: string;
  initialMatch: PublicMatchDto;
  initialLang?: LiveLang;
  initialTheme?: LiveTheme;
}

type ActiveTab = 'live' | 'scorecard' | 'timeline' | 'teams';

function getApiBaseUrl(): string {
  const raw = process.env.NEXT_PUBLIC_API_URL || 'https://server.turfhub.lfvs.in/v1';
  return raw.split('/v1')[0]?.replace(/\/+$/, '') || 'https://server.turfhub.lfvs.in';
}

export function LivePublicMatchClient({
  token,
  initialMatch,
  initialLang = 'en',
  initialTheme = 'light',
}: LivePublicMatchClientProps) {
  const router = useRouter();
  const { user } = useAuth();
  const [match, setMatch] = useState<PublicMatchDto>(initialMatch);
  const [liveSeqCap, setLiveSeqCap] = useState<number>(initialMatch.maxSeq ?? initialMatch.lastSeq);
  const [replaySeq, setReplaySeq] = useState<number | null>(null);
  const [replayLoading, setReplayLoading] = useState(false);
  const [showReplayBar, setShowReplayBar] = useState(
    initialMatch.status === 'COMPLETED' && (initialMatch.lastSeq ?? 0) > 0,
  );

  const [lang, setLang] = useState<LiveLang>(initialLang);
  const [theme, setTheme] = useState<LiveTheme>(initialTheme);
  const [tab, setTab] = useState<ActiveTab>('live');
  const [dataSaver, setDataSaver] = useState(false);
  const [following, setFollowing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [connectionState, setConnectionState] = useState<'sse' | 'poll' | 'paused'>('sse');

  const [bannerQueue, setBannerQueue] = useState<Array<{ key: string; text: string }>>([]);
  const seenHighlightSeqRef = useRef<Set<number>>(new Set());
  const lastSyncedSeqRef = useRef<number>(initialMatch.lastSeq);
  const etagRef = useRef<string>(`"${initialMatch.lastSeq}"`);
  const replaySeqRef = useRef<number | null>(null);
  replaySeqRef.current = replaySeq;

  const isHi = lang === 'hi';
  const copy = LIVE_COPY[lang];
  const scoringTheme = toScoringTheme(theme);

  // Seed initial highlight into queue once on mount
  useEffect(() => {
    const initialHighlights = initialMatch.highlights || [];
    const latest = initialHighlights[initialHighlights.length - 1];
    if (latest) {
      seenHighlightSeqRef.current.add(latest.seq);
      const txt = formatHighlightText(latest, initialMatch, lang);
      if (txt) {
        setBannerQueue([{ key: `${latest.seq}-${latest.kind}`, text: txt }]);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Live clock tick every 1s while match clock running & not in replay mode
  useEffect(() => {
    if (replaySeq !== null || match.status !== 'LIVE' || !match.scoreboard?.clock?.running) {
      return;
    }
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [match.status, match.scoreboard?.clock?.running, replaySeq]);

  const fetchFullMatchSnapshot = useCallback(async () => {
    if (replaySeqRef.current !== null) return;
    try {
      const apiBase = getApiBaseUrl();
      const res = await fetch(`${apiBase}/v1/matches/${encodeURIComponent(token)}`, {
        credentials: 'omit',
      });
      if (!res.ok) return;
      const next = (await res.json()) as PublicMatchDto;
      setMatch(next);
      setLiveSeqCap(prev => Math.max(prev, next.lastSeq));
      lastSyncedSeqRef.current = next.lastSeq;
      etagRef.current = `"${next.lastSeq}"`;
    } catch {
      // Transient network errors handled cleanly by next heartbeat/poll
    }
  }, [token]);

  const pollScoreboardWithEtag = useCallback(async () => {
    if (replaySeqRef.current !== null) return;
    try {
      const apiBase = getApiBaseUrl();
      const headers: Record<string, string> = {};
      if (etagRef.current) headers['If-None-Match'] = etagRef.current;
      const res = await fetch(`${apiBase}/v1/matches/${encodeURIComponent(token)}/scoreboard`, {
        headers,
        credentials: 'omit',
      });
      if (res.status === 304) return;
      if (!res.ok) return;
      const payload = (await res.json()) as {
        seq: number;
        stateVersion: number;
        scoreboard: PublicScoreboardData;
      };
      etagRef.current = `"${payload.seq}"`;
      setLiveSeqCap(prev => Math.max(prev, payload.seq));
      if (payload.seq > lastSyncedSeqRef.current) {
        lastSyncedSeqRef.current = payload.seq;
        setMatch(prev => ({
          ...prev,
          lastSeq: payload.seq,
          stateVersion: payload.stateVersion,
          scoreboard: payload.scoreboard,
        }));
        void fetchFullMatchSnapshot();
      }
    } catch {
      // Ignore transient failure
    }
  }, [fetchFullMatchSnapshot, token]);

  // SSE Stream with automatic Data Saver (10s ETag poll) & visibility pause
  useEffect(() => {
    const isTerminal =
      match.status === 'COMPLETED' || match.status === 'ABANDONED' || match.status === 'CANCELLED';

    if (isTerminal || replaySeq !== null) {
      setConnectionState('paused');
      return;
    }

    let es: EventSource | null = null;
    let pollTimer: number | null = null;
    let reconnectFailures = 0;

    const clearAll = () => {
      if (es) {
        es.close();
        es = null;
      }
      if (pollTimer !== null) {
        window.clearInterval(pollTimer);
        pollTimer = null;
      }
    };

    const startPolling = (ms = 10_000) => {
      clearAll();
      setConnectionState('poll');
      pollTimer = window.setInterval(() => {
        if (!document.hidden) void pollScoreboardWithEtag();
      }, ms);
    };

    const startSse = () => {
      if (dataSaver || typeof EventSource === 'undefined') {
        startPolling(10_000);
        return;
      }
      clearAll();
      setConnectionState('sse');
      const apiBase = getApiBaseUrl();
      es = new EventSource(`${apiBase}/v1/matches/${encodeURIComponent(token)}/stream`);

      const handleSsePayload = (evt: MessageEvent) => {
        reconnectFailures = 0;
        if (replaySeqRef.current !== null) return;
        try {
          const data = JSON.parse(evt.data) as {
            kind?: string;
            seq?: number;
            scoreboard?: PublicScoreboardData;
            highlights?: PublicHighlightItem[];
          };
          if (typeof data.seq === 'number') {
            setLiveSeqCap(prev => Math.max(prev, data.seq!));
            if (data.seq > lastSyncedSeqRef.current) {
              lastSyncedSeqRef.current = data.seq;
              etagRef.current = `"${data.seq}"`;
              void fetchFullMatchSnapshot();
            }
          }
          if (data.scoreboard) {
            setMatch(prev => ({
              ...prev,
              status: data.scoreboard?.status || prev.status,
              scoreboard: data.scoreboard!,
            }));
          }
          if (Array.isArray(data.highlights)) {
            for (const hl of data.highlights) {
              if (!seenHighlightSeqRef.current.has(hl.seq)) {
                seenHighlightSeqRef.current.add(hl.seq);
                const msg = formatHighlightText(hl, match, lang);
                if (msg) {
                  setBannerQueue(q => [...q.slice(-2), { key: `${hl.seq}-${hl.kind}`, text: msg }]);
                }
              }
            }
          }
        } catch {
          // Heartbeat or non-JSON comment
        }
      };

      es.addEventListener('scoreboard', handleSsePayload as EventListener);
      es.addEventListener('match_event', handleSsePayload as EventListener);
      es.onmessage = handleSsePayload;

      es.onerror = () => {
        reconnectFailures += 1;
        if (reconnectFailures >= 3) {
          startPolling(10_000);
        }
      };
    };

    const onVisibility = () => {
      if (document.hidden) {
        clearAll();
        setConnectionState('paused');
      } else {
        void pollScoreboardWithEtag();
        startSse();
      }
    };

    startSse();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      clearAll();
      document.removeEventListener('visibilitychange', onVisibility);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, dataSaver, match.status, replaySeq]);

  // Scrub replay state at sequence `targetSeq`
  useEffect(() => {
    if (replaySeq === null) return;
    let active = true;
    setReplayLoading(true);
    const timer = window.setTimeout(async () => {
      try {
        const apiBase = getApiBaseUrl();
        const res = await fetch(
          `${apiBase}/v1/matches/${encodeURIComponent(token)}/state?atSeq=${replaySeq}`,
          { credentials: 'omit' },
        );
        if (active && res.ok) {
          const hist = (await res.json()) as PublicMatchDto;
          setMatch(hist);
        }
      } finally {
        if (active) setReplayLoading(false);
      }
    }, 200);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [replaySeq, token]);

  const handleReturnLive = () => {
    setReplaySeq(null);
    void fetchFullMatchSnapshot();
  };

  const handleFollowToggle = async () => {
    if (!user) {
      router.push(`/login?redirect=${encodeURIComponent(`/m/${token}`)}`);
      return;
    }
    const nextState = !following;
    setFollowing(nextState);
    try {
      const api = getBrowserApiClient();
      if (nextState) {
        await api.request(`/me/matches/${encodeURIComponent(match.id)}/follow`, 'POST', {
          granularity: 'MILESTONES',
        });
      } else {
        await api.request(`/me/matches/${encodeURIComponent(match.id)}/follow`, 'DELETE');
      }
    } catch {
      // Revert if follow endpoint unavailable or failed
      setFollowing(!nextState);
    }
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  const pageSurface =
    theme === 'high-contrast'
      ? 'bg-white text-black'
      : theme === 'dark'
        ? 'bg-[#090E1A] text-slate-50 dark'
        : 'bg-[#F8FAFC] text-slate-900';

  const cardSurface =
    theme === 'high-contrast'
      ? 'bg-white text-black border-2 border-black'
      : theme === 'dark'
        ? 'bg-[#111827] text-slate-50 border border-slate-800'
        : 'bg-white text-slate-900 border border-slate-200';

  const mutedText =
    theme === 'high-contrast'
      ? 'text-slate-900 font-semibold'
      : theme === 'dark'
        ? 'text-slate-300'
        : 'text-slate-600';

  const headerProps = useMemo(
    () => buildHeaderPropsFromMatch(match, nowMs, lang),
    [match, nowMs, lang],
  );
  const lookups = useMemo(() => buildLookupsFromPublicMatch(match), [match]);
  const activeBanner = bannerQueue[0] || null;
  const recentTimeline = useMemo(
    () => [...(match.timeline || [])].reverse().slice(0, 60),
    [match.timeline],
  );
  const sections = match.scorecard?.sections || [];

  const shareText = `${headerProps.teams[0].name} vs ${headerProps.teams[1].name}`;

  return (
    <div
      data-scoring-console=""
      data-scoring-theme={scoringTheme}
      lang={lang}
      className={`min-h-screen ${pageSurface}`}
    >
      <div className="max-w-3xl mx-auto px-3 sm:px-5 py-3 sm:py-5 space-y-4">
        {/* Top Bar */}
        <header className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Radio className="h-4 w-4 text-emerald-600 shrink-0" />
            <Link
              href="/live"
              className="font-extrabold text-sm tracking-tight hover:underline truncate"
            >
              {copy.brandTitle}
            </Link>
            <span className={`text-xs hidden sm:inline ${mutedText}`}>
              ·{' '}
              {replaySeq !== null
                ? isHi
                  ? `रीप्ले #${replaySeq}`
                  : `Replay #${replaySeq}`
                : connectionState === 'poll'
                  ? isHi
                    ? 'पोलिंग'
                    : 'Polling'
                  : copy.updatedAgo}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setDataSaver(s => !s)}
              aria-pressed={dataSaver}
              className={`min-h-[44px] px-2.5 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 border ${
                dataSaver ? 'bg-primary text-primary-foreground border-primary' : cardSurface
              }`}
            >
              <Wifi className="h-3.5 w-3.5" />
              <span>{copy.dataSaver}</span>
            </button>

            <button
              type="button"
              onClick={() => setLang(l => (l === 'en' ? 'hi' : 'en'))}
              className={`min-h-[44px] px-2.5 rounded-xl text-xs font-extrabold inline-flex items-center gap-1 border ${cardSurface}`}
            >
              <Languages className="h-3.5 w-3.5" />
              <span>{isHi ? 'EN' : 'हिं'}</span>
            </button>

            <div
              className={`inline-flex rounded-xl p-0.5 border ${cardSurface}`}
              role="group"
              aria-label="Theme"
            >
              {(['light', 'dark', 'high-contrast'] as const).map(tk => {
                const Icon = tk === 'light' ? Sun : tk === 'dark' ? Moon : SunMedium;
                const active = theme === tk;
                return (
                  <button
                    key={tk}
                    type="button"
                    aria-label={tk}
                    aria-pressed={active}
                    onClick={() => setTheme(tk)}
                    className={`min-h-[40px] min-w-[40px] px-2 rounded-lg flex items-center justify-center ${
                      active ? 'bg-primary text-primary-foreground' : ''
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => void handleFollowToggle()}
              aria-pressed={following}
              className={`min-h-[44px] px-3 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 border ${
                following ? 'bg-primary text-primary-foreground border-primary' : cardSurface
              }`}
            >
              <Bell className="h-3.5 w-3.5" />
              <span>{following ? copy.following : copy.follow}</span>
            </button>
          </div>
        </header>

        {/* Shared Sticky Scoreboard Hero */}
        <div className="sticky top-2 z-20 space-y-2">
          <ScoreboardHeader
            sport={headerProps.sport}
            variantLabel={headerProps.variantLabel}
            venueName={headerProps.venueName}
            groundName={headerProps.groundName}
            depth={headerProps.depth}
            status={headerProps.status}
            theme={scoringTheme}
            lang={lang}
            spectatorMode
            scorePulseKey={match.lastSeq}
            teams={headerProps.teams}
            cricketMeta={headerProps.cricketMeta}
            clockMeta={headerProps.clockMeta}
          />

          {activeBanner && (
            <HighlightBanner
              idKey={activeBanner.key}
              text={activeBanner.text}
              theme={theme}
              onDismiss={() => setBannerQueue(q => q.slice(1))}
            />
          )}
        </div>

        {/* Optional Timeline Replay Scrubber */}
        {liveSeqCap > 0 && (
          <section className={`rounded-2xl p-3 sm:p-4 space-y-2.5 ${cardSurface}`}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setShowReplayBar(v => !v)}
                className="min-h-[36px] inline-flex items-center gap-1.5 text-xs font-extrabold"
              >
                <History className="h-4 w-4 text-primary" />
                <span>
                  {isHi
                    ? `मैच रीप्ले (इवेंट ${replaySeq ?? liveSeqCap} / ${liveSeqCap})`
                    : `Replay timeline (Event ${replaySeq ?? liveSeqCap} of ${liveSeqCap})`}
                </span>
              </button>

              {replaySeq !== null && (
                <button
                  type="button"
                  onClick={handleReturnLive}
                  className="min-h-[36px] px-2.5 rounded-lg bg-primary text-primary-foreground text-xs font-extrabold inline-flex items-center gap-1"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>{isHi ? 'लाइव पर लौटें' : 'Back to live'}</span>
                </button>
              )}
            </div>

            {showReplayBar && (
              <div className="flex items-center gap-3">
                <span className="font-mono text-xs scoring-tabular">0</span>
                <input
                  type="range"
                  aria-label={isHi ? 'मैच रीप्ले स्लाइडर' : 'Replay sequence scrubber'}
                  min={0}
                  max={liveSeqCap}
                  value={replaySeq ?? liveSeqCap}
                  onChange={e => setReplaySeq(Number(e.target.value))}
                  className="flex-1 h-2 accent-emerald-600 cursor-pointer"
                />
                <span className="font-mono text-xs scoring-tabular">
                  {replayLoading ? '...' : liveSeqCap}
                </span>
              </div>
            )}
          </section>
        )}

        {/* Calm Segment Tabs */}
        <nav
          aria-label="Match sections"
          className={`grid grid-cols-4 gap-1 p-1 rounded-2xl ${cardSurface}`}
        >
          {(
            [
              { id: 'live', label: copy.tabLive },
              { id: 'scorecard', label: copy.tabScorecard },
              { id: 'timeline', label: copy.tabTimeline },
              { id: 'teams', label: copy.tabTeams },
            ] as const
          ).map(item => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`min-h-[44px] rounded-xl text-xs sm:text-sm font-extrabold transition-colors ${
                  active ? 'bg-primary text-primary-foreground' : mutedText
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Tab Body */}
        {tab === 'live' && (
          <section className={`rounded-2xl p-4 space-y-2.5 ${cardSurface}`}>
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs sm:text-sm font-extrabold">{copy.commentaryTitle}</h2>
              <span className={`text-xs ${mutedText}`}>
                {match.sport} · {headerProps.depth}
              </span>
            </div>
            {recentTimeline.length === 0 ? (
              <p className={`text-xs ${mutedText}`}>
                {isHi ? 'मैच शुरू होने की प्रतीक्षा है।' : 'Waiting for the first play.'}
              </p>
            ) : (
              <div className="divide-y divide-current/15 text-xs sm:text-sm">
                {recentTimeline.slice(0, 12).map(ev => (
                  <div key={ev.seq} className="py-2.5 flex items-start gap-2.5">
                    <span className="scoring-tabular font-mono font-bold px-2 py-0.5 rounded bg-muted text-foreground shrink-0">
                      #{ev.seq}
                    </span>
                    <span className="font-medium leading-snug">
                      {ev.message
                        ? formatEngineMessage(ev.message.key, ev.message.params, lookups, lang)
                        : ev.type}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {tab === 'scorecard' && (
          <section className={`rounded-2xl p-4 space-y-4 ${cardSurface}`}>
            <h2 className="font-extrabold text-sm">{copy.tabScorecard}</h2>
            {sections.length === 0 ? (
              <div className="space-y-2 text-sm">
                {headerProps.teams.map(t => (
                  <div
                    key={t.shortName}
                    className="flex items-center justify-between py-1.5 border-b border-current/10 last:border-0"
                  >
                    <span className="font-bold">{t.name}</span>
                    <span className="scoring-tabular font-black">{t.score}</span>
                  </div>
                ))}
              </div>
            ) : (
              sections.map((sec, idx) => (
                <div
                  key={idx}
                  className="space-y-2 pt-2 border-t border-current/15 first:border-0 first:pt-0"
                >
                  <div className="flex items-center justify-between text-xs font-extrabold">
                    <span>
                      {sec.inningsNumber
                        ? `${isHi ? 'पारी' : 'Innings'} ${String(sec.inningsNumber)}`
                        : String(sec.title || `Section ${idx + 1}`)}
                    </span>
                    {sec.total && typeof sec.total === 'object' ? (
                      <span className="scoring-tabular">
                        {String((sec.total as Record<string, unknown>).runs ?? 0)}/
                        {String((sec.total as Record<string, unknown>).wickets ?? 0)} (
                        {String((sec.total as Record<string, unknown>).overs ?? '0.0')} ov)
                      </span>
                    ) : null}
                  </div>
                  {Array.isArray(sec.batters) && sec.batters.length > 0 && (
                    <div className="overflow-x-auto text-xs">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className={`border-b border-current/15 ${mutedText}`}>
                            <th className="py-1.5 pr-2 font-semibold">
                              {isHi ? 'बल्लेबाज़' : 'Batter'}
                            </th>
                            <th className="py-1.5 px-2 text-right font-semibold">R</th>
                            <th className="py-1.5 px-2 text-right font-semibold">B</th>
                            <th className="py-1.5 px-2 text-right font-semibold">4s</th>
                            <th className="py-1.5 pl-2 text-right font-semibold">6s</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-current/10 scoring-tabular">
                          {(sec.batters as Array<Record<string, unknown>>).map(b => (
                            <tr key={String(b.playerId || b.batterId)}>
                              <td className="py-1.5 pr-2 font-bold">
                                {lookups.participants?.[String(b.playerId || b.batterId)] ||
                                  String(b.playerId || 'Batter')}
                              </td>
                              <td className="py-1.5 px-2 text-right font-black">
                                {String(b.runs ?? 0)}
                              </td>
                              <td className="py-1.5 px-2 text-right">
                                {String(b.ballsFaced ?? 0)}
                              </td>
                              <td className="py-1.5 px-2 text-right">{String(b.fours ?? 0)}</td>
                              <td className="py-1.5 pl-2 text-right">{String(b.sixes ?? 0)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              ))
            )}
          </section>
        )}

        {tab === 'timeline' && (
          <section className={`rounded-2xl p-4 space-y-2 text-xs sm:text-sm ${cardSurface}`}>
            <h2 className="font-extrabold text-sm">{copy.tabTimeline}</h2>
            {recentTimeline.map(ev => (
              <div
                key={ev.seq}
                className="py-2 border-b border-current/10 last:border-0 flex gap-2"
              >
                <span className="font-mono font-bold text-xs opacity-70 shrink-0">#{ev.seq}</span>
                <span>
                  {ev.message
                    ? formatEngineMessage(ev.message.key, ev.message.params, lookups, lang)
                    : ev.type}
                </span>
              </div>
            ))}
          </section>
        )}

        {tab === 'teams' && (
          <section className={`rounded-2xl p-4 space-y-3 text-xs sm:text-sm ${cardSurface}`}>
            <h2 className="font-extrabold text-sm">{copy.tabTeams}</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {match.teams.map(t => (
                <div key={t.teamId} className="rounded-xl border border-current/15 p-3 space-y-1.5">
                  <div className="font-extrabold">
                    {t.name} ({t.shortName})
                  </div>
                  <ul className={`space-y-1 text-xs ${mutedText}`}>
                    {match.participants
                      .filter(p => p.teamId === t.teamId)
                      .map(p => (
                        <li key={p.participantId} className="flex items-center justify-between">
                          <span>{p.displayName}</span>
                          {p.role && <span className="font-mono text-[11px]">{p.role}</span>}
                        </li>
                      ))}
                  </ul>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Calm Actions & Footer */}
        <footer className="space-y-3 pt-1">
          <div className="flex flex-wrap gap-2">
            <a
              href={`https://wa.me/?text=${encodeURIComponent(
                `${shareText} — ${typeof window !== 'undefined' ? window.location.origin : 'https://www.turfhost.tech'}/m/${token}`,
              )}`}
              target="_blank"
              rel="noopener noreferrer"
              className={`inline-flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-xl text-xs font-extrabold ${
                theme === 'high-contrast'
                  ? 'bg-black text-white border-2 border-black'
                  : 'bg-emerald-800 hover:bg-emerald-900 text-white'
              }`}
            >
              <span>{copy.shareWhatsApp}</span>
            </a>
            <button
              type="button"
              onClick={() => void handleCopyLink()}
              className={`inline-flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-xl text-xs font-bold ${cardSurface}`}
            >
              <Copy className="h-4 w-4" />
              <span>{copied ? (isHi ? 'कॉपी हो गया' : 'Copied') : copy.copyLink}</span>
            </button>
            <a
              href={`turfhub://matches/${encodeURIComponent(token)}`}
              className={`inline-flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-xl text-xs font-bold ${cardSurface}`}
            >
              <ExternalLink className="h-4 w-4" />
              <span>{copy.openApp}</span>
            </a>
          </div>

          <div
            className={`flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-current/15 text-xs ${mutedText}`}
          >
            <span>{copy.poweredBy}</span>
            <Link href="/live" className="font-bold hover:underline">
              {match.venue.venueName} · {isHi ? 'सभी लाइव मैच' : 'All live matches'}
            </Link>
          </div>
        </footer>
      </div>
    </div>
  );
}
