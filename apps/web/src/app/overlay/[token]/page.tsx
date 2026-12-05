import React from 'react';
import type { Metadata } from 'next';
import { createScoringApi } from '@turfhub/api-client';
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
  const scale = searchParams?.scale ? Number(searchParams?.scale) || 1 : 1;

  let match: PublicMatchDto | null = null;
  if (token) {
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
