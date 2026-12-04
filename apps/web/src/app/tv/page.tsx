import React from 'react';
import { TvDisplayDesignView } from '@/components/live/TvDisplayDesignView';
import { TvPairedRuntime } from '@/components/live/TvPairedRuntime';
import type { LiveLang, LiveTheme } from '@/components/live/LiveGateCopy';

export const metadata = {
  title: 'TurfHub Clubhouse TV Display',
  robots: { index: false, follow: false },
};

export default function TvDisplayPage({
  searchParams,
}: {
  searchParams?: { demo?: string; lang?: string; theme?: string };
}) {
  if (searchParams?.demo) {
    const mode =
      searchParams.demo === 'football'
        ? 'football'
        : searchParams.demo === 'idle'
          ? 'idle'
          : 'cricket';
    const lang: LiveLang = searchParams.lang === 'hi' ? 'hi' : 'en';
    const theme: LiveTheme =
      searchParams.theme === 'light'
        ? 'light'
        : searchParams.theme === 'high-contrast' || searchParams.theme === 'sunlight'
          ? 'high-contrast'
          : 'dark';

    return <TvDisplayDesignView initialMode={mode} initialLang={lang} initialTheme={theme} />;
  }

  return <TvPairedRuntime />;
}
