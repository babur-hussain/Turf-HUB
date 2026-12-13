'use client';

import React, { useMemo, useState } from 'react';
import { Check, Copy, ExternalLink, Tv2 } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';

interface OverlayUrlBuilderProps {
  shareTokenOrId: string;
}

export function buildStreamOverlayUrl(
  shareTokenOrId: string,
  opts: {
    theme: 'dark' | 'light' | 'glass';
    pos: 'bottom' | 'top';
    lang: 'en' | 'hi';
    highlights: boolean;
  },
): string {
  const base =
    typeof window !== 'undefined'
      ? window.location.origin
      : process.env.NEXT_PUBLIC_APP_URL || 'https://www.turfhost.tech';
  const params = new URLSearchParams({
    theme: opts.theme,
    pos: opts.pos,
    lang: opts.lang,
    highlights: opts.highlights ? '1' : '0',
  });
  return `${base}/overlay/${encodeURIComponent(shareTokenOrId)}?${params.toString()}`;
}

export function OverlayUrlBuilder({ shareTokenOrId }: OverlayUrlBuilderProps) {
  const [theme, setTheme] = useState<'dark' | 'light' | 'glass'>('dark');
  const [pos, setPos] = useState<'bottom' | 'top'>('bottom');
  const [lang, setLang] = useState<'en' | 'hi'>('en');
  const [highlights, setHighlights] = useState(true);
  const [copied, setCopied] = useState(false);

  const url = useMemo(
    () => buildStreamOverlayUrl(shareTokenOrId, { theme, pos, lang, highlights }),
    [shareTokenOrId, theme, pos, lang, highlights],
  );

  return (
    <section className="space-y-3 rounded-xl border border-border p-3.5 bg-background/50">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-muted-foreground">
          <Tv2 className="h-4 w-4" /> OBS / YouTube Stream Overlay
        </span>
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-xs font-bold text-primary hover:underline"
        >
          <span>Open 1920x1080 preview</span>
          <ExternalLink className="h-3.5 w-3.5" />
        </a>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
        <label className="space-y-1">
          <span className="font-semibold text-muted-foreground">Theme</span>
          <select
            value={theme}
            onChange={e => setTheme(e.target.value as 'dark' | 'light' | 'glass')}
            className="w-full min-h-[38px] rounded-lg border border-input bg-background px-2 font-semibold"
          >
            <option value="dark">Dark broadcast</option>
            <option value="light">Light card</option>
            <option value="glass">Glass</option>
          </select>
        </label>

        <label className="space-y-1">
          <span className="font-semibold text-muted-foreground">Position</span>
          <select
            value={pos}
            onChange={e => setPos(e.target.value as 'bottom' | 'top')}
            className="w-full min-h-[38px] rounded-lg border border-input bg-background px-2 font-semibold"
          >
            <option value="bottom">Lower third</option>
            <option value="top">Top bar</option>
          </select>
        </label>

        <label className="space-y-1">
          <span className="font-semibold text-muted-foreground">Language</span>
          <select
            value={lang}
            onChange={e => setLang(e.target.value as 'en' | 'hi')}
            className="w-full min-h-[38px] rounded-lg border border-input bg-background px-2 font-semibold"
          >
            <option value="en">English</option>
            <option value="hi">Hindi (हिं)</option>
          </select>
        </label>

        <label className="space-y-1">
          <span className="font-semibold text-muted-foreground">Highlights</span>
          <select
            value={highlights ? '1' : '0'}
            onChange={e => setHighlights(e.target.value === '1')}
            className="w-full min-h-[38px] rounded-lg border border-input bg-background px-2 font-semibold"
          >
            <option value="1">Show popups</option>
            <option value="0">Score bar only</option>
          </select>
        </label>
      </div>

      {/* Transparency checkerboard preview */}
      <div
        className="rounded-xl border border-border p-3 flex items-center justify-center min-h-[78px]"
        style={{
          backgroundImage:
            'linear-gradient(45deg, rgba(148,163,184,0.18) 25%, transparent 25%), linear-gradient(-45deg, rgba(148,163,184,0.18) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, rgba(148,163,184,0.18) 75%), linear-gradient(-45deg, transparent 75%, rgba(148,163,184,0.18) 75%)',
          backgroundSize: '16px 16px',
          backgroundPosition: '0 0, 0 8px, 8px -8px, -8px 0px',
        }}
      >
        <div
          className={`w-full rounded-xl px-3 py-2 flex items-center justify-between text-xs font-extrabold ${
            theme === 'light'
              ? 'bg-white/95 text-slate-950 border border-slate-300'
              : theme === 'glass'
                ? 'bg-slate-950/75 text-white border border-white/25'
                : 'bg-[#0B1220]/95 text-white border border-slate-700'
          }`}
        >
          <span>{pos === 'top' ? 'TOP BAR' : 'LOWER THIRD'} · LIVE SCORE</span>
          <span className="font-mono opacity-80">1920x1080 Transparent</span>
        </div>
      </div>

      <div className="flex gap-2">
        <Input
          readOnly
          value={url}
          aria-label="OBS Overlay URL"
          className="min-h-[40px] text-xs font-mono"
        />
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            navigator.clipboard?.writeText(url);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
          }}
          className="min-h-[40px] px-3 shrink-0 text-xs font-bold gap-1"
        >
          {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
          <span>{copied ? 'Copied' : 'Copy OBS URL'}</span>
        </Button>
      </div>
    </section>
  );
}
