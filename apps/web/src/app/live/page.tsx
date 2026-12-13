import React from 'react';
import { createScoringApi } from '@turfhub/api-client';
import { getServerApiClient } from '@/lib/api/server';
import { LiveDiscoveryClient } from '@/components/live/LiveDiscoveryClient';
import type { PublicLiveSummaryDto } from '@/components/live/live-match-adapter';

export const dynamic = 'force-dynamic';

export const metadata = {
  title: 'Live Matches | Turf Host',
  description: 'Watch live local cricket, football, badminton, and kabaddi matches on Turf Host.',
};

export default async function LiveMatchesPage() {
  let initialMatches: PublicLiveSummaryDto[] = [];
  try {
    const scoringApi = createScoringApi(getServerApiClient());
    const res = (await scoringApi.listLiveMatches({ limit: 40 })) as
      { data?: PublicLiveSummaryDto[] } | PublicLiveSummaryDto[];
    initialMatches = Array.isArray(res) ? res : res?.data || [];
  } catch {
    initialMatches = [];
  }

  return <LiveDiscoveryClient initialMatches={initialMatches} />;
}
