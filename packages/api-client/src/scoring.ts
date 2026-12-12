import { ApiClient } from './client';
import { RequestOptions } from './types';

export type ScoringDepth = 'QUICK' | 'STANDARD' | 'DETAILED';
export type MatchVisibility = 'PRIVATE' | 'PARTICIPANTS' | 'LINK' | 'PUBLIC';

export interface ScoringTeamSetup {
  teamId: string;
  name: string;
  shortName: string;
  colour?: string;
}

export interface ScoringParticipantSetup {
  participantId: string;
  displayName: string;
  teamId: string;
  role?: string;
  isGuest?: boolean;
  isMinor?: boolean;
}

export interface CreateMatchPayload {
  venueId: string;
  groundId: string;
  bookingId?: string;
  sport: string;
  variant?: string;
  depth?: ScoringDepth;
  configOverrides?: Record<string, unknown>;
  title?: string;
  scheduledAt: string;
  teams: ScoringTeamSetup[];
  participants?: ScoringParticipantSetup[];
  visibility?: MatchVisibility;
}

export interface AppendEventInput {
  eventId: string;
  type: string;
  payload?: Record<string, unknown>;
  clientAt?: string;
  recordedAt?: string;
  replacesSeq?: number;
}

export interface AppendEventsPayload extends AppendEventInput {
  expectedSeq?: number;
}

export interface AppendEventsBatchPayload {
  expectedSeq?: number;
  events: AppendEventInput[];
}

function normalizeAppendEvent(input: AppendEventInput & { expectedSeq?: number }) {
  const { recordedAt, clientAt, ...rest } = input;
  return {
    ...rest,
    ...(clientAt || recordedAt ? { clientAt: clientAt || recordedAt } : {}),
  };
}

export function createScoringApi(client: ApiClient) {
  return {
    // Public Catalogue & Live Discovery
    getSportsCatalogue: (options?: RequestOptions) =>
      client.request<any[]>('/meta/sports', 'GET', undefined, { ...options, skipAuth: true }),
    listLiveMatches: (
      params?: { sport?: string; city?: string; venueId?: string; limit?: number },
      options?: RequestOptions,
    ) => client.request<any[]>('/live', 'GET', undefined, { ...options, params, skipAuth: true }),
    listVenueMatches: (
      venueId: string,
      params?: { status?: string; sport?: string; limit?: number },
      options?: RequestOptions,
    ) =>
      client.request<any[]>(`/venues/${venueId}/matches`, 'GET', undefined, {
        ...options,
        params,
        skipAuth: true,
      }),
    getPublicMatch: (idOrShareToken: string, options?: RequestOptions) =>
      client.request<any>(`/matches/${idOrShareToken}`, 'GET', undefined, options),
    getMatchState: (
      idOrShareToken: string,
      params?: { atSeq?: number },
      options?: RequestOptions,
    ) =>
      client.request<any>(`/matches/${idOrShareToken}/state`, 'GET', undefined, {
        ...options,
        params,
      }),
    getScoreboard: (idOrShareToken: string, options?: RequestOptions) =>
      client.request<any>(`/matches/${idOrShareToken}/scoreboard`, 'GET', undefined, options),
    getStreamUrl: (idOrShareToken: string, baseUrl: string) => {
      const cleanBase = baseUrl.replace(/\/+$/, '');
      const prefix = cleanBase.endsWith('/v1') ? '' : '/v1';
      return `${cleanBase}${prefix}/matches/${idOrShareToken}/stream`;
    },

    // Player Claim / Decline / Privacy Opt-out
    claimMatch: (
      matchId: string,
      payload: { code: string; isMinor?: boolean; participantId?: string },
      options?: RequestOptions,
    ) => {
      const { code, isMinor } = payload;
      return client.request<any>(
        `/matches/${matchId}/claim`,
        'POST',
        { code, ...(isMinor !== undefined ? { isMinor } : {}) },
        options,
      );
    },
    declineMatchClaim: (matchId: string, options?: RequestOptions) =>
      client.request<any>(`/matches/${matchId}/decline`, 'POST', {}, options),
    removeMeFromMatch: (matchId: string, options?: RequestOptions) =>
      client.request<any>(`/matches/${matchId}/remove-me`, 'POST', {}, options),

    // Owner / Scorer Console APIs
    getSuggestions: (
      params?: { groundId?: string; bookingId?: string },
      options?: RequestOptions,
    ) =>
      client.request<any>('/owner/matches/suggestions', 'GET', undefined, { ...options, params }),
    createMatch: (payload: CreateMatchPayload, options?: RequestOptions) =>
      client.request<any>('/owner/matches', 'POST', payload, options),
    listOwnerMatches: (
      params?: {
        venueId?: string;
        groundId?: string;
        bookingId?: string;
        status?: string;
        sport?: string;
        from?: string;
        to?: string;
        cursor?: string;
        limit?: number;
      },
      options?: RequestOptions,
    ) => client.request<any>('/owner/matches', 'GET', undefined, { ...options, params }),
    getOwnerMatch: (matchId: string, options?: RequestOptions) =>
      client.request<any>(`/owner/matches/${matchId}`, 'GET', undefined, options),
    listOwnerMatchEvents: (
      matchId: string,
      params?: { cursor?: number; limit?: number },
      options?: RequestOptions,
    ) =>
      client.request<any>(`/owner/matches/${matchId}/events`, 'GET', undefined, {
        ...options,
        params,
      }),
    getRecentParticipants: (params?: { q?: string; limit?: number }, options?: RequestOptions) =>
      client.request<any>('/owner/participants/recent', 'GET', undefined, { ...options, params }),
    getBookingsForScoring: (
      params?: { date?: string; venueId?: string },
      options?: RequestOptions,
    ) =>
      client.request<any>('/owner/bookings/for-scoring', 'GET', undefined, { ...options, params }),
    updateOwnerMatch: (
      matchId: string,
      payload: {
        visibility?: MatchVisibility;
        teams?: ScoringTeamSetup[];
        scheduledAt?: string;
        depth?: ScoringDepth;
      },
      options?: RequestOptions,
    ) => client.request<any>(`/owner/matches/${matchId}`, 'PATCH', payload, options),

    appendEvent: (matchId: string, payload: AppendEventsPayload, options?: RequestOptions) =>
      client.request<any>(
        `/owner/matches/${matchId}/events`,
        'POST',
        normalizeAppendEvent(payload),
        options,
      ),
    appendEventsBatch: (
      matchId: string,
      payload: AppendEventsBatchPayload,
      options?: RequestOptions,
    ) =>
      client.request<any>(
        `/owner/matches/${matchId}/events/batch`,
        'POST',
        { events: payload.events.map(normalizeAppendEvent) },
        options,
      ),
    undoMatch: (
      matchId: string,
      payload: { targetSeq?: number; count?: number; reason?: string; expectedSeq?: number },
      options?: RequestOptions,
    ) => client.request<any>(`/owner/matches/${matchId}/undo`, 'POST', payload, options),
    correctMatch: (
      matchId: string,
      payload: {
        voidSeqs: number[];
        reason: string;
        replacements?: Array<{
          replacesSeq: number;
          type: string;
          payload: Record<string, unknown>;
        }>;
        expectedSeq?: number;
      },
      options?: RequestOptions,
    ) => client.request<any>(`/owner/matches/${matchId}/corrections`, 'POST', payload, options),
    changeDepth: (
      matchId: string,
      payload: { depth: ScoringDepth; reason?: string; expectedSeq?: number },
      options?: RequestOptions,
    ) => client.request<any>(`/owner/matches/${matchId}/depth`, 'POST', payload, options),

    startMatch: (
      matchId: string,
      payload: Record<string, unknown> = {},
      options?: RequestOptions,
    ) => client.request<any>(`/owner/matches/${matchId}/start`, 'POST', payload, options),
    pauseMatch: (matchId: string, payload: { reason?: string } = {}, options?: RequestOptions) =>
      client.request<any>(`/owner/matches/${matchId}/pause`, 'POST', payload, options),
    resumeMatch: (
      matchId: string,
      payload: Record<string, unknown> = {},
      options?: RequestOptions,
    ) => client.request<any>(`/owner/matches/${matchId}/resume`, 'POST', payload, options),
    endMatch: (matchId: string, payload: Record<string, unknown> = {}, options?: RequestOptions) =>
      client.request<any>(`/owner/matches/${matchId}/end`, 'POST', payload, options),
    abandonMatch: (
      matchId: string,
      payload: { reason: string; expectedSeq?: number; winnerTeamId?: string },
      options?: RequestOptions,
    ) => {
      const { reason, expectedSeq } = payload;
      return client.request<any>(
        `/owner/matches/${matchId}/abandon`,
        'POST',
        { reason, ...(expectedSeq !== undefined ? { expectedSeq } : {}) },
        options,
      );
    },
    cancelMatch: (matchId: string, payload: { reason?: string } = {}, options?: RequestOptions) =>
      client.request<any>(`/owner/matches/${matchId}/cancel`, 'POST', payload, options),

    claimScorerLease: (
      matchId: string,
      payload: { leaseTtlSec?: number } = {},
      options?: RequestOptions,
    ) => client.request<any>(`/owner/matches/${matchId}/scorer/claim`, 'POST', payload, options),
    releaseScorerLease: (matchId: string, options?: RequestOptions) =>
      client.request<any>(`/owner/matches/${matchId}/scorer/release`, 'POST', {}, options),
    takeoverScorerLease: (
      matchId: string,
      payload: { reason?: string; leaseTtlSec?: number } = {},
      options?: RequestOptions,
    ) => client.request<any>(`/owner/matches/${matchId}/scorer/takeover`, 'POST', payload, options),

    addParticipant: (matchId: string, payload: ScoringParticipantSetup, options?: RequestOptions) =>
      client.request<any>(`/owner/matches/${matchId}/participants`, 'POST', payload, options),
    removeParticipant: (
      matchId: string,
      participantId: string,
      payload: { reason?: string } = {},
      options?: RequestOptions,
    ) =>
      client.request<any>(
        `/owner/matches/${matchId}/participants/${participantId}`,
        'DELETE',
        payload,
        options,
      ),
    generateClaimCode: (matchId: string, participantId: string, options?: RequestOptions) =>
      client.request<any>(
        `/owner/matches/${matchId}/participants/${participantId}/claim-codes`,
        'POST',
        {},
        options,
      ),
    rotateShareLink: (matchId: string, options?: RequestOptions) =>
      client.request<any>(`/owner/matches/${matchId}/share/rotate`, 'POST', {}, options),

    // Clubhouse TV Displays (Owner Management)
    pairTvDisplay: (
      payload: { code: string; venueId: string; groundId?: string; name: string },
      options?: RequestOptions,
    ) => client.request<any>('/owner/tv/pair', 'POST', payload, options),
    listTvDisplays: (params?: { venueId?: string }, options?: RequestOptions) =>
      client.request<any>('/owner/tv/displays', 'GET', undefined, { ...options, params }),
    updateTvDisplay: (
      id: string,
      payload: {
        name?: string;
        groundId?: string | null;
        mode?: 'AUTO' | 'PINNED' | 'IDLE';
        pinnedMatchId?: string | null;
        theme?: 'dark' | 'light' | 'high-contrast';
        lang?: 'en' | 'hi';
      },
      options?: RequestOptions,
    ) => client.request<any>(`/owner/tv/displays/${id}`, 'PATCH', payload, options),
    revokeTvDisplay: (id: string, options?: RequestOptions) =>
      client.request<any>(`/owner/tv/displays/${id}`, 'DELETE', undefined, options),

    // Admin Moderation
    adminListMatches: (
      params?: { sport?: string; status?: string; hidden?: boolean; limit?: number },
      options?: RequestOptions,
    ) => client.request<any[]>('/admin/matches', 'GET', undefined, { ...options, params }),
    adminCorrectMatch: (
      matchId: string,
      payload: Record<string, unknown>,
      options?: RequestOptions,
    ) => client.request<any>(`/admin/matches/${matchId}/correct`, 'POST', payload, options),
    adminHideMatch: (matchId: string, payload: { reason: string }, options?: RequestOptions) =>
      client.request<any>(`/admin/matches/${matchId}/hide`, 'POST', payload, options),
    adminUnhideMatch: (
      matchId: string,
      payload: { reason?: string } = {},
      options?: RequestOptions,
    ) => client.request<any>(`/admin/matches/${matchId}/unhide`, 'POST', payload, options),
  };
}
