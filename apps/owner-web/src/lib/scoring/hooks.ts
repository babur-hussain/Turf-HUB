'use client';

import { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { getBrowserApiClient } from '@/lib/api/browser';
import { getScoringApi, isHttpStatusError } from './api';

export interface CatalogueVariant {
  variantId: string;
  labelKey: string;
  defaultTeamSize: number;
  typicalDurationMinutes?: number;
  configDefaults: Record<string, unknown>;
}

export interface CatalogueSportItem {
  key: string;
  label: string;
  name?: string;
  labels?: {
    en?: string;
    hi?: string;
  };
  packId: string;
  packVersion: string;
  family: string;
  category: string;
  iconKey: string;
  enabled: boolean;
  scorable?: boolean;
  defaultVariant?: string;
  defaultTeamSize?: number;
  typicalDurationMinutes?: number;
  defaultDepth: 'QUICK' | 'STANDARD' | 'DETAILED';
  supportedDepths: Array<'QUICK' | 'STANDARD' | 'DETAILED'>;
  supportedTeamSizes: { min: number; max: number; recommended: number[] };
  variants: CatalogueVariant[];
  configSchema: {
    type?: string;
    properties?: Record<string, Record<string, unknown>>;
    required?: string[];
  };
  defaultConfig: Record<string, unknown>;
  warning?: string;
}

function formatCatalogueSportKey(rawKey?: string): string {
  const key = String(rawKey || '').trim();
  if (!key) return 'Sport';
  return key
    .split('_')
    .filter(Boolean)
    .map(w => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(' ');
}

export interface RawCatalogueSportInput extends Omit<Partial<CatalogueSportItem>, 'variants'> {
  sportId?: string;
  allowedTeamSizes?: CatalogueSportItem['supportedTeamSizes'];
  variants?: ReadonlyArray<CatalogueVariant | Record<string, unknown>>;
}

export function normalizeCatalogueSportItem(raw: RawCatalogueSportInput): CatalogueSportItem {
  const key = String(raw?.key || raw?.sportId || raw?.packId || 'CUSTOM_POINTS').toUpperCase();
  const packId = String(raw?.packId || raw?.sportId || key).toUpperCase();
  const displayLabel =
    String(raw?.label || '').trim() ||
    String(raw?.name || '').trim() ||
    String(raw?.labels?.en || '').trim() ||
    formatCatalogueSportKey(key);

  const teamSizes = raw?.supportedTeamSizes ||
    raw?.allowedTeamSizes || {
      min: 1,
      max: 15,
      recommended: [5],
    };

  return {
    ...raw,
    key,
    packId,
    label: displayLabel,
    name: String(raw?.name || displayLabel),
    labels: raw?.labels || { en: displayLabel },
    packVersion: String(raw?.packVersion || '1.0.0'),
    family: String(raw?.family || 'custom'),
    category: String(raw?.category || 'CUSTOM'),
    iconKey: String(raw?.iconKey || key.toLowerCase()),
    enabled: Boolean(raw?.enabled ?? true),
    defaultDepth: (raw?.defaultDepth || 'QUICK') as 'QUICK' | 'STANDARD' | 'DETAILED',
    supportedDepths: Array.isArray(raw?.supportedDepths)
      ? raw.supportedDepths
      : ['QUICK', 'STANDARD', 'DETAILED'],
    supportedTeamSizes: {
      min: Number(teamSizes.min ?? 1),
      max: Number(teamSizes.max ?? 15),
      recommended: Array.isArray(teamSizes.recommended) ? teamSizes.recommended : [5],
    },
    variants: Array.isArray(raw?.variants) ? (raw.variants as CatalogueVariant[]) : [],
    configSchema:
      raw?.configSchema && typeof raw.configSchema === 'object'
        ? raw.configSchema
        : { type: 'object', properties: {} },
    defaultConfig:
      raw?.defaultConfig && typeof raw.defaultConfig === 'object' ? raw.defaultConfig : {},
  };
}

export interface OwnerVenueOption {
  _id?: string;
  id?: string;
  name: string;
  sports?: string[];
}

export interface OwnerGroundOption {
  _id?: string;
  id?: string;
  name: string;
  sport?: string;
  sports?: string[];
}

export interface OwnerMatchListItem {
  _id?: string;
  id?: string;
  venueId: string;
  groundId: string;
  bookingId?: string;
  sport: string;
  variant?: string;
  title?: string;
  status: 'SCHEDULED' | 'LIVE' | 'PAUSED' | 'COMPLETED' | 'ABANDONED' | 'CANCELLED';
  scheduledAt: string;
  lastSeq: number;
  revision?: number;
  ruleset?: {
    packId: string;
    packVersion: string;
    depth?: 'QUICK' | 'STANDARD' | 'DETAILED';
    config?: Record<string, unknown>;
  };
  teams: Array<{ teamId: string; name: string; shortName: string; colour?: string }>;
  scorerLease?: { userId?: string; expiresAt?: string };
  shareToken?: string;
  visibility?: string;
  state?: {
    scoreboard?: {
      teams?: Array<{
        teamId: string;
        name: string;
        shortName: string;
        colour?: string;
        primaryText: string;
        secondaryText?: string;
      }>;
      clock?: Record<string, unknown>;
      currentPeriod?: string | number;
      liveDetails?: Record<string, unknown>;
      result?: { status?: string; winnerTeamId?: string };
    };
  };
}

export interface BookingForScoringItem {
  bookingId: string;
  venueId: string | null;
  venueName: string | null;
  groundId: string | null;
  groundName: string | null;
  sport: string;
  startTime: string;
  endTime: string;
  customerFirstName: string | null;
  suggestedPack: {
    packId: string;
    variant: string;
    recommendedDepth: 'QUICK' | 'STANDARD' | 'DETAILED';
  };
  linkedMatch: {
    matchId: string;
    status: string;
    sport: string;
    lastSeq: number;
  } | null;
}

export interface RecentParticipantItem {
  displayName: string;
  role?: string;
  isMinor: boolean;
  lastUsedAt: string;
}

export function useSportsCatalogue() {
  return useQuery<CatalogueSportItem[]>({
    queryKey: ['meta', 'sports'],
    queryFn: async () => {
      const api = getScoringApi();
      const raw = await api.getSportsCatalogue();
      if (!Array.isArray(raw)) return [];
      return raw.map(normalizeCatalogueSportItem);
    },
    staleTime: 5 * 60_000,
  });
}

export function useOwnerVenues(enabled = true) {
  return useQuery<OwnerVenueOption[]>({
    queryKey: ['owner', 'venues'],
    enabled,
    queryFn: async () => {
      const res = await getBrowserApiClient().request<
        OwnerVenueOption[] | { data?: OwnerVenueOption[]; items?: OwnerVenueOption[] }
      >('/owner/venues', 'GET');
      if (Array.isArray(res)) return res;
      if (Array.isArray(res?.data)) return res.data;
      if (Array.isArray(res?.items)) return res.items;
      return [];
    },
    staleTime: 60_000,
  });
}

export function useVenueGrounds(venueId?: string) {
  return useQuery<OwnerGroundOption[]>({
    queryKey: ['owner', 'venues', venueId || 'none', 'grounds'],
    enabled: Boolean(venueId),
    queryFn: async () => {
      const res = await getBrowserApiClient().request<
        OwnerGroundOption[] | { data?: OwnerGroundOption[] }
      >(`/owner/venues/${venueId}/grounds`, 'GET');
      if (Array.isArray(res)) return res;
      if (Array.isArray(res?.data)) return res.data;
      return [];
    },
    staleTime: 60_000,
  });
}

export function useOwnerMatchesList(
  filters: {
    venueId?: string;
    groundId?: string;
    sport?: string;
    status?: string;
    from?: string;
    to?: string;
    cursor?: string;
    limit?: number;
  },
  enabled = true,
) {
  return useQuery<{
    data: OwnerMatchListItem[];
    meta: { limit: number; hasMore: boolean; nextCursor: string | null };
  }>({
    queryKey: ['owner', 'matches', filters],
    enabled,
    queryFn: async () => {
      const cleanParams: Record<string, string | number> = {};
      if (filters.venueId) cleanParams.venueId = filters.venueId;
      if (filters.groundId) cleanParams.groundId = filters.groundId;
      if (filters.sport) cleanParams.sport = filters.sport;
      if (filters.status) cleanParams.status = filters.status;
      if (filters.from) cleanParams.from = filters.from;
      if (filters.to) cleanParams.to = filters.to;
      if (filters.cursor) cleanParams.cursor = filters.cursor;
      cleanParams.limit = filters.limit || 20;
      const res = await getScoringApi().listOwnerMatches(cleanParams);
      if (Array.isArray(res)) {
        return {
          data: res,
          meta: { limit: cleanParams.limit as number, hasMore: false, nextCursor: null },
        };
      }
      return res;
    },
    retry: (count, err) =>
      !isHttpStatusError(err, 403) && !isHttpStatusError(err, 404) && count < 1,
    refetchInterval: query =>
      query.state.status === 'error' ? false : filters.status === 'LIVE' ? 10_000 : false,
  });
}

function mapLegacyBookingToScoringItem(b: any): BookingForScoringItem {
  const sportUpper = String(b.sport || 'CRICKET').toUpperCase();
  const packId = sportUpper === 'FOOTBALL' || sportUpper === 'FUTSAL' ? 'FOOTBALL' : sportUpper;
  const fullName = String(b.customer?.name || b.customerName || '').trim();
  const firstName = fullName ? fullName.split(/\s+/)[0] || null : null;

  return {
    bookingId: String(b._id || b.id || ''),
    venueId: b.venueId ? String(b.venueId) : null,
    venueName: b.venueName || null,
    groundId: b.groundId ? String(b.groundId) : null,
    groundName: b.groundName || null,
    sport: sportUpper,
    startTime: b.startTime || '',
    endTime: b.endTime || '',
    customerFirstName: firstName,
    suggestedPack: {
      packId,
      variant: packId === 'CRICKET' ? 'BOX_CRICKET' : 'STANDARD',
      recommendedDepth: 'STANDARD',
    },
    linkedMatch: b.linkedMatch || null,
  };
}

export function useBookingsForScoring(date?: string, venueId?: string, enabled = true) {
  return useQuery<{ date: string; data: BookingForScoringItem[] }>({
    queryKey: ['owner', 'bookings-for-scoring', date || 'today', venueId || 'all'],
    enabled,
    queryFn: async () => {
      try {
        return await getScoringApi().getBookingsForScoring({
          ...(date ? { date } : {}),
          ...(venueId ? { venueId } : {}),
        });
      } catch (err) {
        if (!isHttpStatusError(err, 404) && !isHttpStatusError(err, 500)) {
          throw err;
        }
        const targetDate = date || new Date().toISOString().slice(0, 10);
        const res = await getBrowserApiClient().owner.getBookings({
          status: 'CONFIRMED',
          limit: 50,
          ...(venueId ? { venueId } : {}),
        });
        const list: any[] = Array.isArray(res) ? res : res?.data || res?.bookings || [];
        const dayBookings = list
          .filter(b => {
            const isoDay = String(b.startTime || b.date || '').slice(0, 10);
            return !isoDay || isoDay === targetDate;
          })
          .map(mapLegacyBookingToScoringItem);
        return { date: targetDate, data: dayBookings };
      }
    },
    retry: (count, err) =>
      !isHttpStatusError(err, 403) && !isHttpStatusError(err, 404) && count < 1,
  });
}

export function useRecentParticipants(q = '', enabled = true) {
  return useQuery<{ data: RecentParticipantItem[] }>({
    queryKey: ['owner', 'recent-participants', q],
    enabled,
    queryFn: async () => getScoringApi().getRecentParticipants({ q: q || undefined, limit: 50 }),
    staleTime: 60_000,
    retry: false,
  });
}

export interface MatchSuggestionResult {
  groundId: string | null;
  venueId: string | null;
  bookingId: string | null;
  groundSport?: string;
  suggestedPack?: {
    packId: string;
    variant: string;
    recommendedDepth: 'QUICK' | 'STANDARD' | 'DETAILED';
    enabled?: boolean;
    warning?: string | null;
  };
  suggestedTitle?: string;
  suggestedScheduledAt?: string | null;
  suggestedTeams?: Array<{ teamId: string; name: string; shortName: string }>;
  suggestedParticipants?: Array<{
    participantId: string;
    displayName: string;
    teamId: string;
    role?: string;
    isGuest?: boolean;
  }>;
}

export function useMatchSuggestions(bookingId?: string, groundId?: string) {
  return useQuery<MatchSuggestionResult>({
    queryKey: ['owner', 'match-suggestions', bookingId || 'none', groundId || 'none'],
    enabled: Boolean(bookingId || groundId),
    queryFn: async () => getScoringApi().getSuggestions({ bookingId, groundId }),
    retry: false,
  });
}

/**
 * Subscribes to live public/link-shared SSE scoreboard updates for live match cards
 * and invalidates the owner matches list query whenever a scoreboard event arrives.
 */
export function useLiveMatchCardsRealtime(liveMatches: OwnerMatchListItem[], enabled: boolean) {
  const queryClient = useQueryClient();
  const [connectedCount, setConnectedCount] = useState(0);
  const tokensKey = liveMatches
    .filter(m => m.shareToken || m.visibility === 'PUBLIC')
    .slice(0, 6)
    .map(m => m.shareToken || m._id || m.id || '')
    .filter(Boolean)
    .join(',');

  useEffect(() => {
    if (!enabled || !tokensKey || typeof EventSource === 'undefined') {
      setConnectedCount(0);
      return;
    }

    const baseUrl = process.env.NEXT_PUBLIC_API_URL || 'https://server.turfhub.lfvs.in/v1';
    const api = getScoringApi();
    const sources: EventSource[] = [];

    for (const token of tokensKey.split(',')) {
      if (!token) continue;
      const es = new EventSource(api.getStreamUrl(token, baseUrl));
      es.onmessage = () => {
        queryClient.invalidateQueries({ queryKey: ['owner', 'matches'] });
      };
      es.onerror = () => {
        // SSE auto-reconnects; polling fallback in useOwnerMatchesList covers errors
      };
      sources.push(es);
    }

    setConnectedCount(sources.length);
    return () => {
      for (const s of sources) s.close();
      setConnectedCount(0);
    };
  }, [enabled, tokensKey, queryClient]);

  return { sseConnectedCount: connectedCount };
}
