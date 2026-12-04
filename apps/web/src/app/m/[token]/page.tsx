import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { createScoringApi } from '@turfhub/api-client';
import { PublicLiveDesignView } from '@/components/live/PublicLiveDesignView';
import { LivePublicMatchClient } from '@/components/live/LivePublicMatchClient';
import type { LiveLang, LiveTheme } from '@/components/live/LiveGateCopy';
import type { PublicMatchDto } from '@/components/live/live-match-adapter';
import { getServerApiClient } from '@/lib/api/server';

export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: { token: string };
}): Promise<Metadata> {
  return {
    title: 'Live Match Scoreboard | TurfHub',
    description: 'Follow ball-by-ball and play-by-play live scores on TurfHub.',
    robots: { index: false, follow: false },
    referrer: 'no-referrer',
    openGraph: {
      title: 'Live Score | TurfHub',
      description: 'Live scoreboard, commentary highlights & replay on TurfHub.',
      images: [`/m/${encodeURIComponent(params.token)}/opengraph-image`],
    },
  };
}

export default async function PublicMatchLivePage({
  params,
  searchParams,
}: {
  params: { token: string };
  searchParams?: { lang?: string; theme?: string };
}) {
  const token = params.token || '';
  const initialLang: LiveLang = searchParams?.lang === 'hi' ? 'hi' : 'en';
  const initialTheme: LiveTheme =
    searchParams?.theme === 'dark'
      ? 'dark'
      : searchParams?.theme === 'high-contrast' || searchParams?.theme === 'sunlight'
        ? 'high-contrast'
        : 'light';

  if (
    token === 'demo-cricket' ||
    token === 'demo-football' ||
    token === 'cricket' ||
    token === 'football'
  ) {
    return (
      <PublicLiveDesignView token={token} initialLang={initialLang} initialTheme={initialTheme} />
    );
  }

  let match: PublicMatchDto | null = null;
  try {
    const scoringApi = createScoringApi(getServerApiClient());
    match = (await scoringApi.getPublicMatch(token)) as PublicMatchDto;
  } catch {
    match = null;
  }

  if (!match) {
    return (
      <main className="min-h-screen flex flex-col items-center justify-center p-6 text-center space-y-4">
        <h1 className="text-xl font-extrabold">Match not found</h1>
        <p className="text-sm text-muted-foreground max-w-md">
          This live scoreboard link may have expired or is restricted to match participants.
        </p>
        <div className="flex flex-wrap gap-2 justify-center">
          <Link
            href="/live"
            className="inline-flex items-center min-h-[44px] px-4 rounded-xl bg-primary text-primary-foreground text-sm font-bold"
          >
            Browse live matches
          </Link>
          <Link
            href="/venues"
            className="inline-flex items-center min-h-[44px] px-4 rounded-xl border border-border bg-background text-sm font-bold"
          >
            Find games near you
          </Link>
        </div>
      </main>
    );
  }

  return (
    <LivePublicMatchClient
      token={token}
      initialMatch={match}
      initialLang={initialLang}
      initialTheme={initialTheme}
    />
  );
}
