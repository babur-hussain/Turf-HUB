'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import { useTheme } from 'next-themes';
import { ArrowLeft, Globe, Lock, Moon, Sun, SunMedium, Wifi } from 'lucide-react';
import { formatGateMessage, GateLang } from './design-gate-i18n';
import type { ScoringThemeMode } from './team-contrast';

interface ScoringConsoleToolbarProps {
  scoringTheme: ScoringThemeMode;
  onScoringThemeChange: (next: ScoringThemeMode) => void;
  lang: GateLang;
  onLangChange: (next: GateLang) => void;
  backHref?: string;
  leaseSeconds?: number;
  showLeaseStatus?: boolean;
}

export function useDesignGatePreferences() {
  const { resolvedTheme, setTheme } = useTheme();
  const [scoringTheme, setScoringThemeState] = React.useState<ScoringThemeMode>(() =>
    resolvedTheme === 'dark' ? 'dark' : 'light',
  );
  const [lang, setLangState] = React.useState<GateLang>('en');

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const qTheme = params.get('theme') as ScoringThemeMode | null;
    const qLang = params.get('lang') as GateLang | null;
    const savedTheme = window.localStorage.getItem(
      'turfhub_scoring_theme',
    ) as ScoringThemeMode | null;
    const savedLang = window.localStorage.getItem('turfhub_scoring_lang') as GateLang | null;

    if (qTheme === 'light' || qTheme === 'dark' || qTheme === 'sunlight') {
      setScoringThemeState(qTheme);
      if (qTheme !== 'sunlight') setTheme(qTheme);
    } else if (savedTheme === 'sunlight') {
      setScoringThemeState('sunlight');
    } else {
      setScoringThemeState(resolvedTheme === 'dark' ? 'dark' : 'light');
    }

    const resolvedLang: GateLang =
      qLang === 'en' || qLang === 'hi' ? qLang : savedLang === 'hi' ? 'hi' : 'en';
    setLangState(resolvedLang);
  }, [resolvedTheme, setTheme]);

  const setScoringTheme = (next: ScoringThemeMode) => {
    setScoringThemeState(next);
    if (next === 'light' || next === 'dark') {
      setTheme(next);
    }
    if (typeof window !== 'undefined') {
      window.localStorage.setItem('turfhub_scoring_theme', next);
    }
  };

  const setLang = (next: GateLang) => {
    setLangState(next);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem('turfhub_scoring_lang', next);
      document.cookie = `NEXT_LOCALE=${next}; path=/; max-age=31536000; SameSite=Lax`;
    }
  };

  return { scoringTheme, setScoringTheme, lang, setLang };
}

export function ScoringConsoleToolbar({
  scoringTheme,
  onScoringThemeChange,
  lang,
  onLangChange,
  backHref,
  leaseSeconds = 18,
  showLeaseStatus = true,
}: ScoringConsoleToolbarProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2.5 pb-3">
      <div className="flex flex-wrap items-center gap-2">
        {backHref && (
          <Link
            href={backHref}
            className="inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-xl border border-border bg-card text-foreground text-sm font-semibold hover:bg-muted transition-colors"
          >
            <ArrowLeft className="h-4 w-4 shrink-0" />
            <span>{formatGateMessage(lang, 'backToMatches')}</span>
          </Link>
        )}

        {showLeaseStatus && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-xl border border-border bg-card text-xs font-semibold text-foreground">
              <Lock className="h-3.5 w-3.5 text-primary shrink-0" />
              <span>{formatGateMessage(lang, 'leaseHeldByYou', { sec: leaseSeconds })}</span>
            </span>
            <span className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-xl border border-border bg-card text-xs font-semibold text-foreground">
              <Wifi className="h-3.5 w-3.5 text-primary shrink-0" />
              <span>{formatGateMessage(lang, 'onlineLabel')}</span>
            </span>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {/* Theme Selector: Light / Dark / Sunlight */}
        <div
          role="group"
          aria-label="Theme mode"
          className="inline-flex rounded-xl border border-border bg-card p-1 gap-1"
        >
          {(
            [
              { id: 'light', icon: Sun, labelKey: 'themeLight' },
              { id: 'dark', icon: Moon, labelKey: 'themeDark' },
              { id: 'sunlight', icon: SunMedium, labelKey: 'themeSunlight' },
            ] as const
          ).map(opt => {
            const Icon = opt.icon;
            const active = scoringTheme === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onScoringThemeChange(opt.id)}
                className={`inline-flex items-center gap-1.5 min-h-[44px] px-2.5 rounded-lg text-xs font-bold transition-colors ${
                  active
                    ? 'bg-primary text-primary-foreground'
                    : 'text-foreground/80 hover:bg-muted'
                }`}
                aria-pressed={active}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span>{formatGateMessage(lang, opt.labelKey)}</span>
              </button>
            );
          })}
        </div>

        {/* Language Selector: EN / HI */}
        <div
          role="group"
          aria-label="Language toggle"
          className="inline-flex rounded-xl border border-border bg-card p-1 gap-1"
        >
          {(['en', 'hi'] as const).map(code => {
            const active = lang === code;
            return (
              <button
                key={code}
                type="button"
                onClick={() => onLangChange(code)}
                className={`inline-flex items-center gap-1 min-h-[44px] px-2.5 rounded-lg text-xs font-bold transition-colors ${
                  active
                    ? 'bg-primary text-primary-foreground'
                    : 'text-foreground/80 hover:bg-muted'
                }`}
                aria-pressed={active}
              >
                <Globe className="h-3.5 w-3.5 shrink-0" />
                <span>{code === 'en' ? 'EN' : 'हिन्दी'}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
