'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { Calendar, Clock, Sparkles, Tv } from 'lucide-react';
import { ScoreboardHeader } from '@/components/scoring/ScoreboardHeader';
import { formatEngineMessage } from '@/lib/scoring/message-catalog';
import { LIVE_COPY, type LiveLang, type LiveTheme } from './LiveGateCopy';
import {
  buildHeaderPropsFromMatch,
  formatHighlightText,
  toScoringTheme,
  type PublicHighlightItem,
  type PublicLiveSummaryDto,
  type PublicMatchDto,
  type PublicScoreboardData,
} from './live-match-adapter';

interface TvDisplayConfig {
  displayId: string;
  venueId: string;
  groundId?: string;
  name: string;
  mode: 'AUTO' | 'PINNED' | 'IDLE';
  pinnedMatchId?: string;
  theme: LiveTheme;
  lang: LiveLang;
}

interface TvBootstrapPayload {
  display: TvDisplayConfig;
  venue: { venueName: string; city: string };
  activeMatch: PublicMatchDto | null;
  idleData: {
    schedule: PublicLiveSummaryDto[];
    recentFinals: PublicLiveSummaryDto[];
    bookUrl: string;
  };
}

const STORAGE_TOKEN_KEY = 'turfhub_tv_device_token';

function getApiBaseUrl(): string {
  const raw = process.env.NEXT_PUBLIC_API_URL || 'https://server.turfhub.lfvs.in/v1';
  return raw.split('/v1')[0]?.replace(/\/+$/, '') || 'https://server.turfhub.lfvs.in';
}

export function TvPairedRuntime() {
  const [deviceToken, setDeviceToken] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);

  // Pairing flow state
  const [pairCode, setPairCode] = useState<string>('');
  const [pairSecret, setPairSecret] = useState<string>('');
  const [pairExpiresAt, setPairExpiresAt] = useState<number>(0);
  const [pairQr, setPairQr] = useState<string>('');

  // Paired display runtime state
  const [bootstrap, setBootstrap] = useState<TvBootstrapPayload | null>(null);
  const [matchQr, setMatchQr] = useState<string>('');
  const [bookQr, setBookQr] = useState<string>('');
  const [highlightText, setHighlightText] = useState<string | null>(null);
  const [clockLabel, setClockLabel] = useState<string>('');
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [sseHealthy, setSseHealthy] = useState<boolean>(true);

  const lastMessageMsRef = useRef<number>(Date.now());
  const mountedMsRef = useRef<number>(Date.now());

  useEffect(() => {
    const saved =
      typeof window !== 'undefined' ? window.localStorage.getItem(STORAGE_TOKEN_KEY) : null;
    if (saved) setDeviceToken(saved);
    setHydrated(true);
  }, []);

  // Nightly 04:00 IST clean memory reload after > 60 minutes uptime
  useEffect(() => {
    const checkClockAndNightlyReload = () => {
      const d = new Date();
      try {
        const istHour = Number(
          new Intl.DateTimeFormat('en-US', {
            timeZone: 'Asia/Kolkata',
            hour: '2-digit',
            hour12: false,
          }).format(d),
        );
        const istTime = new Intl.DateTimeFormat('en-GB', {
          timeZone: 'Asia/Kolkata',
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
        }).format(d);
        setClockLabel(`${istTime} IST`);

        const uptimeMs = Date.now() - mountedMsRef.current;
        const todayKey = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(d);
        const alreadyReloaded =
          window.sessionStorage.getItem('turfhub_tv_nightly_reload') === todayKey;
        if (istHour === 4 && uptimeMs > 3_600_000 && !alreadyReloaded) {
          window.sessionStorage.setItem('turfhub_tv_nightly_reload', todayKey);
          window.location.reload();
        }
      } catch {
        setClockLabel(d.toTimeString().slice(0, 5));
      }
      setNowMs(Date.now());
    };

    checkClockAndNightlyReload();
    const id = window.setInterval(checkClockAndNightlyReload, 15_000);
    return () => window.clearInterval(id);
  }, []);

  // Tick 1s when running clock match is active
  useEffect(() => {
    if (!bootstrap?.activeMatch?.scoreboard?.clock?.running) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [bootstrap?.activeMatch?.scoreboard?.clock?.running]);

  const startPairing = useCallback(async () => {
    try {
      const res = await fetch(`${getApiBaseUrl()}/v1/tv/pair/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });
      if (!res.ok) return;
      const data = (await res.json()) as { code: string; secret: string; expiresAt: string };
      setPairCode(data.code);
      setPairSecret(data.secret);
      setPairExpiresAt(Date.parse(data.expiresAt));
      const claimUrl = `${window.location.origin}/owner/displays?code=${encodeURIComponent(data.code)}`;
      const qr = await QRCode.toDataURL(claimUrl, { width: 320, margin: 1 });
      setPairQr(qr);
    } catch {
      // Retry via interval
    }
  }, []);

  // Initiate and poll pairing when unpaired
  useEffect(() => {
    if (!hydrated || deviceToken) return;
    void startPairing();
  }, [hydrated, deviceToken, startPairing]);

  useEffect(() => {
    if (!hydrated || deviceToken || !pairCode || !pairSecret) return;

    const id = window.setInterval(async () => {
      if (pairExpiresAt && Date.now() > pairExpiresAt - 10_000) {
        void startPairing();
        return;
      }
      try {
        const res = await fetch(
          `${getApiBaseUrl()}/v1/tv/pair/status?code=${encodeURIComponent(pairCode)}&secret=${encodeURIComponent(pairSecret)}`,
        );
        if (!res.ok) return;
        const data = (await res.json()) as { status: string; deviceToken?: string };
        if (data.status === 'EXPIRED') {
          void startPairing();
        } else if (data.status === 'CLAIMED' && data.deviceToken) {
          window.localStorage.setItem(STORAGE_TOKEN_KEY, data.deviceToken);
          setDeviceToken(data.deviceToken);
        }
      } catch {
        // Retry next tick
      }
    }, 2500);

    return () => window.clearInterval(id);
  }, [hydrated, deviceToken, pairCode, pairSecret, pairExpiresAt, startPairing]);

  const loadBootstrap = useCallback(async (token: string) => {
    try {
      const res = await fetch(`${getApiBaseUrl()}/v1/tv/display/bootstrap`, {
        headers: { Authorization: `Device ${token}` },
      });
      if (res.status === 401) {
        window.localStorage.removeItem(STORAGE_TOKEN_KEY);
        setDeviceToken(null);
        setBootstrap(null);
        return;
      }
      if (!res.ok) return;
      const data = (await res.json()) as TvBootstrapPayload;
      setBootstrap(data);
      lastMessageMsRef.current = Date.now();
    } catch {
      // Watchdog handles retry
    }
  }, []);

  // Paired SSE + 60s Watchdog Recovery
  useEffect(() => {
    if (!deviceToken) return;
    void loadBootstrap(deviceToken);

    let es: EventSource | null = null;
    let reconnectAttempt = 0;
    let reconnectTimer: number | null = null;

    const connectSse = () => {
      if (typeof EventSource === 'undefined') return;
      es?.close();
      const url = `${getApiBaseUrl()}/v1/tv/display/stream?deviceToken=${encodeURIComponent(deviceToken)}`;
      es = new EventSource(url);

      const touch = () => {
        lastMessageMsRef.current = Date.now();
        reconnectAttempt = 0;
        setSseHealthy(true);
      };

      es.addEventListener('bootstrap', evt => {
        touch();
        try {
          setBootstrap(JSON.parse((evt as MessageEvent).data) as TvBootstrapPayload);
        } catch {
          // Ignore malformed bootstrap frame
        }
      });

      es.addEventListener('heartbeat', () => {
        touch();
      });

      es.onmessage = evt => {
        touch();
        try {
          const payload = JSON.parse(evt.data) as {
            kind?: string;
            scoreboard?: PublicScoreboardData;
            highlights?: PublicHighlightItem[];
          };
          if (payload.kind === 'DISPLAY_REVOKED') {
            window.localStorage.removeItem(STORAGE_TOKEN_KEY);
            setDeviceToken(null);
            setBootstrap(null);
            return;
          }
          if (payload.kind === 'DISPLAY_CONFIG_UPDATED') {
            void loadBootstrap(deviceToken);
            return;
          }
          if (payload.kind === 'SCOREBOARD_UPDATE' && payload.scoreboard) {
            setBootstrap(prev => {
              if (!prev || !prev.activeMatch) return prev;
              const nextMatch: PublicMatchDto = {
                ...prev.activeMatch,
                status: payload.scoreboard!.status,
                lastSeq: payload.scoreboard!.seq,
                scoreboard: payload.scoreboard!,
              };
              if (Array.isArray(payload.highlights) && payload.highlights[0]) {
                const msg = formatHighlightText(
                  payload.highlights[0],
                  nextMatch,
                  prev.display.lang || 'en',
                );
                if (msg) {
                  setHighlightText(msg);
                  window.setTimeout(() => setHighlightText(null), 6000);
                }
              }
              return { ...prev, activeMatch: nextMatch };
            });
          }
        } catch {
          // Ignore malformed payload
        }
      };

      es.onerror = () => {
        setSseHealthy(false);
        es?.close();
        reconnectAttempt += 1;
        const delayMs = Math.min(30_000, 1000 * Math.pow(2, reconnectAttempt));
        reconnectTimer = window.setTimeout(connectSse, delayMs);
      };
    };

    connectSse();

    const watchdog = window.setInterval(() => {
      if (Date.now() - lastMessageMsRef.current > 60_000) {
        setSseHealthy(false);
        void loadBootstrap(deviceToken);
        connectSse();
      }
    }, 15_000);

    return () => {
      es?.close();
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      window.clearInterval(watchdog);
    };
  }, [deviceToken, loadBootstrap]);

  // Update QR codes when activeMatch or venue changes
  useEffect(() => {
    const base =
      typeof window !== 'undefined' ? window.location.origin : 'https://www.turfhost.tech';
    if (bootstrap?.activeMatch?.id) {
      QRCode.toDataURL(`${base}/m/${bootstrap.activeMatch.id}`, { width: 220, margin: 1 })
        .then(setMatchQr)
        .catch(() => {});
    }
    if (bootstrap?.idleData?.bookUrl) {
      QRCode.toDataURL(bootstrap.idleData.bookUrl, { width: 240, margin: 1 })
        .then(setBookQr)
        .catch(() => {});
    }
  }, [bootstrap?.activeMatch?.id, bootstrap?.idleData?.bookUrl]);

  const lang: LiveLang = bootstrap?.display?.lang || 'en';
  const theme: LiveTheme = bootstrap?.display?.theme || 'dark';
  const copy = LIVE_COPY[lang];
  const isHi = lang === 'hi';

  // Unpaired TV screen
  if (!hydrated) {
    return <div className="min-h-screen bg-[#060A14]" />;
  }

  if (!deviceToken || !bootstrap) {
    return (
      <div
        data-scoring-console=""
        className="min-h-screen w-full bg-[#060A14] text-slate-50 flex flex-col justify-between p-[clamp(1.5rem,3vw,4rem)]"
      >
        <header className="flex items-center justify-between border-b border-white/15 pb-5">
          <div className="flex items-center gap-3">
            <Tv className="h-8 w-8 text-emerald-400" />
            <span className="font-black text-[clamp(1.3rem,2.2vw,3.2rem)]">
              TurfHub Clubhouse TV
            </span>
          </div>
          <span className="font-mono font-black text-[clamp(1.2rem,2vw,3rem)] scoring-tabular">
            {clockLabel || '—'}
          </span>
        </header>

        <main className="my-auto flex flex-col lg:flex-row items-center justify-center gap-12">
          <div className="rounded-3xl bg-[#0F172A] border border-slate-700 p-8 sm:p-12 text-center space-y-5 max-w-xl w-full">
            <p className="text-sm sm:text-lg font-bold text-slate-300 uppercase tracking-wider">
              Enter pairing code in Owner Dashboard → TV Displays
            </p>
            <div
              data-testid="tv-pairing-code"
              className="font-mono font-black tracking-[0.22em] text-emerald-400 scoring-tabular text-[clamp(3rem,6vw,7rem)]"
            >
              {pairCode || '......'}
            </div>
            <p className="text-xs sm:text-base text-slate-400">
              Code refreshes automatically every 10 minutes until paired.
            </p>
          </div>

          {pairQr && (
            <div className="rounded-3xl bg-white text-slate-950 p-6 flex flex-col items-center gap-3 shadow-2xl">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={pairQr} alt="Scan to pair display" className="w-56 h-56" />
              <span className="text-sm font-extrabold">Scan with Owner phone</span>
            </div>
          )}
        </main>

        <footer className="text-xs sm:text-sm text-slate-400 flex items-center justify-between border-t border-white/15 pt-4">
          <span>Powered by TurfHub</span>
          <span>Pair once · Unattended auto-recovery enabled</span>
        </footer>
      </div>
    );
  }

  const bgSurface =
    theme === 'high-contrast'
      ? 'bg-white text-black'
      : theme === 'dark'
        ? 'bg-[#060A14] text-slate-50 dark'
        : 'bg-[#F8FAFC] text-slate-900';

  const cardSurface =
    theme === 'high-contrast'
      ? 'bg-white text-black border-2 border-black'
      : theme === 'dark'
        ? 'bg-[#0F172A] text-slate-50 border border-slate-800'
        : 'bg-white text-slate-900 border border-slate-200';

  const mutedText =
    theme === 'high-contrast'
      ? 'text-slate-900 font-semibold'
      : theme === 'dark'
        ? 'text-slate-300'
        : 'text-slate-600';

  const activeMatch = bootstrap.display.mode === 'IDLE' ? null : bootstrap.activeMatch;
  const headerProps = activeMatch ? buildHeaderPropsFromMatch(activeMatch, nowMs, lang) : null;

  return (
    <div
      data-scoring-console=""
      data-scoring-theme={toScoringTheme(theme)}
      lang={lang}
      className={`min-h-screen w-full overflow-hidden flex flex-col justify-between p-[clamp(1.25rem,2.4vw,3.5rem)] ${bgSurface}`}
    >
      <div className="scoring-tv-burn-drift flex-1 flex flex-col justify-between gap-[clamp(1rem,2vh,2.5rem)] max-w-[3600px] w-full mx-auto">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-current/15 pb-[clamp(0.75rem,1.4vh,1.75rem)]">
          <div className="flex items-center gap-3 min-w-0">
            <Tv className="h-[clamp(1.5rem,2vw,3.5rem)] w-[clamp(1.5rem,2vw,3.5rem)] text-emerald-500 shrink-0" />
            <span className="font-black tracking-tight truncate text-[clamp(1.25rem,2vw,3.8rem)]">
              {bootstrap.venue.venueName}
            </span>
            <span className={`text-[clamp(0.95rem,1.3vw,2.4rem)] ${mutedText}`}>
              · {bootstrap.display.name}
            </span>
          </div>

          <span className="scoring-tabular font-mono font-black text-[clamp(1.2rem,1.9vw,3.5rem)]">
            {clockLabel}
          </span>
        </header>

        {activeMatch && headerProps ? (
          <main className="my-auto space-y-[clamp(1rem,2vh,2.5rem)]">
            <ScoreboardHeader
              sport={headerProps.sport}
              variantLabel={headerProps.variantLabel}
              venueName={headerProps.venueName}
              groundName={headerProps.groundName}
              depth={headerProps.depth}
              status={headerProps.status}
              theme={toScoringTheme(theme)}
              lang={lang}
              spectatorMode
              largeDisplay
              scorePulseKey={activeMatch.lastSeq}
              teams={headerProps.teams}
              cricketMeta={headerProps.cricketMeta}
              clockMeta={headerProps.clockMeta}
            />

            {highlightText && (
              <div
                className={`rounded-2xl px-[clamp(1.25rem,2vw,3rem)] py-[clamp(0.75rem,1.4vh,1.75rem)] flex items-center gap-3 font-black text-[clamp(1.15rem,1.7vw,3.1rem)] ${
                  theme === 'high-contrast'
                    ? 'bg-[#FEF3C7] text-black border-2 border-black'
                    : 'bg-amber-400 text-slate-950'
                }`}
              >
                <Sparkles className="h-[clamp(1.3rem,1.8vw,3.2rem)] w-[clamp(1.3rem,1.8vw,3.2rem)] shrink-0" />
                <span className="truncate">{highlightText}</span>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-[clamp(1rem,2vw,2.5rem)] items-center">
              <div
                className={`lg:col-span-8 rounded-2xl p-[clamp(1rem,1.8vw,2.5rem)] ${cardSurface}`}
              >
                {activeMatch.timeline?.[activeMatch.timeline.length - 1] ? (
                  <div className="text-[clamp(1rem,1.45vw,2.6rem)] font-bold">
                    {formatEngineMessage(
                      activeMatch.timeline[activeMatch.timeline.length - 1]!.message?.key,
                      activeMatch.timeline[activeMatch.timeline.length - 1]!.message?.params,
                      {},
                      lang,
                    ) || activeMatch.timeline[activeMatch.timeline.length - 1]!.type}
                  </div>
                ) : (
                  <div className={`text-[clamp(1rem,1.45vw,2.6rem)] ${mutedText}`}>
                    {isHi ? 'मैच अपडेट के लिए तैयार' : 'Connected · Live updates active'}
                  </div>
                )}
              </div>

              <div
                className={`lg:col-span-4 rounded-2xl p-[clamp(0.75rem,1.4vw,2rem)] flex items-center gap-4 ${cardSurface}`}
              >
                {matchQr && (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={matchQr}
                    alt="Scan live match"
                    className="w-[clamp(4rem,5.5vw,9.5rem)] h-[clamp(4rem,5.5vw,9.5rem)] rounded-xl bg-white p-1 border border-border shrink-0"
                  />
                )}
                <span className={`font-bold text-[clamp(0.9rem,1.2vw,2.1rem)] ${mutedText}`}>
                  {copy.tvScanMatchDesc}
                </span>
              </div>
            </div>
          </main>
        ) : (
          <main className="grid grid-cols-1 lg:grid-cols-12 gap-[clamp(1.25rem,2vw,3rem)] my-auto">
            <section
              className={`lg:col-span-7 rounded-3xl p-[clamp(1.25rem,2.4vw,3.5rem)] space-y-5 ${cardSurface}`}
            >
              <h2 className="font-black flex items-center gap-3 text-[clamp(1.3rem,2vw,3.6rem)]">
                <Calendar className="h-[1em] w-[1em] text-emerald-500 shrink-0" />
                <span>{copy.tvIdleScheduleTitle}</span>
              </h2>
              <div className="divide-y divide-current/15">
                {(bootstrap.idleData?.schedule || []).length === 0 ? (
                  <p className={`py-4 text-[clamp(1rem,1.4vw,2.4rem)] ${mutedText}`}>
                    {isHi
                      ? 'आज के कोई अन्य आगामी मैच निर्धारित नहीं हैं।'
                      : 'No upcoming matches queued right now.'}
                  </p>
                ) : (
                  bootstrap.idleData.schedule.map(slot => (
                    <div
                      key={slot.id}
                      className="py-[clamp(0.75rem,1.3vh,1.75rem)] flex items-center justify-between gap-4"
                    >
                      <div>
                        <div className="font-extrabold text-[clamp(1.1rem,1.65vw,3rem)]">
                          {(slot.teams || []).map(t => t.name).join(' vs ')}
                        </div>
                        <div className={`text-[clamp(0.9rem,1.25vw,2.2rem)] ${mutedText}`}>
                          {slot.sport}{' '}
                          {slot.variant ? `· ${slot.variant.split('_').join(' ')}` : ''}
                        </div>
                      </div>
                      <span className="scoring-tabular font-mono font-black px-3.5 py-1.5 rounded-xl bg-emerald-500 text-slate-950 text-[clamp(1rem,1.4vw,2.5rem)]">
                        {slot.status}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </section>

            <div className="lg:col-span-5 flex flex-col gap-[clamp(1.25rem,2vw,3rem)]">
              <section
                className={`rounded-3xl p-[clamp(1.25rem,2.2vw,3rem)] space-y-4 ${cardSurface}`}
              >
                <h2 className="font-black text-[clamp(1.2rem,1.8vw,3.2rem)]">
                  {copy.tvIdleResultsTitle}
                </h2>
                {(bootstrap.idleData?.recentFinals || []).map(r => (
                  <div
                    key={r.id}
                    className="pt-2 border-t border-current/15 first:border-0 first:pt-0"
                  >
                    <div className="font-bold text-[clamp(1rem,1.35vw,2.4rem)]">
                      {(r.teams || []).map(t => t.name).join(' vs ')}
                    </div>
                    <div className="text-[clamp(0.95rem,1.25vw,2.2rem)] font-bold text-emerald-500">
                      {r.sport} · {r.status}
                    </div>
                  </div>
                ))}
              </section>

              <section
                className={`rounded-3xl p-[clamp(1.25rem,2.2vw,3rem)] flex items-center gap-5 ${cardSurface}`}
              >
                {bookQr && (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={bookQr}
                    alt="Scan to book a turf"
                    className="w-[clamp(5.5rem,8vw,14rem)] h-[clamp(5.5rem,8vw,14rem)] rounded-2xl bg-white p-1.5 border border-border shrink-0"
                  />
                )}
                <div className="space-y-1.5">
                  <div className="font-black text-[clamp(1.15rem,1.7vw,3rem)]">
                    {copy.tvIdleBookTitle}
                  </div>
                  <p className={`text-[clamp(0.9rem,1.2vw,2.1rem)] ${mutedText}`}>
                    {copy.tvIdleBookDesc}
                  </p>
                </div>
              </section>
            </div>
          </main>
        )}

        <footer className="flex items-center justify-between pt-2 border-t border-current/15 text-xs">
          <div className="flex items-center gap-2">
            <Clock className="h-4 w-4 shrink-0" />
            <span className={`text-[clamp(0.85rem,1vw,1.8rem)] ${mutedText}`}>
              {copy.poweredBy} · {!sseHealthy ? 'Reconnecting...' : 'Live'}
            </span>
          </div>
          <span className={`text-[clamp(0.8rem,1vw,1.6rem)] ${mutedText}`}>
            Mode: {bootstrap.display.mode}
          </span>
        </footer>
      </div>
    </div>
  );
}
