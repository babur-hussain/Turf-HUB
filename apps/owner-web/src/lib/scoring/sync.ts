'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { LegalActionsResult } from '@turfhub/scoring-engine';
import { extractApiErrorCode, getScoringApi, isHttpStatusError } from './api';
import { formatApiErrorForScorer, type NameLookupMaps } from './message-catalog';

export interface PendingTimelineItem {
  eventId: string;
  type: string;
  payload: Record<string, unknown>;
  recordedAt: string;
  status: 'pending' | 'retrying' | 'failed';
  retryAttempt: number;
  errorMessage?: string;
}

export interface RedoableUndoneEvent {
  type: string;
  payload: Record<string, unknown>;
  label: string;
  undoneAtMs: number;
}

export interface LeaseState {
  isHolder: boolean;
  holderUserId: string | null;
  expiresAt: string | null;
  secondsRemaining: number;
  claiming: boolean;
  takeoverRequiredReason: boolean;
  displacedNotice: string | null;
}

export interface MatchPadDetail {
  match: {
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
    startedAt?: string;
    endedAt?: string;
    lastSeq: number;
    revision: number;
    shareToken?: string;
    visibility: string;
    scorerLease?: { userId?: string; expiresAt?: string };
    ruleset: {
      packId: string;
      packVersion: string;
      depth?: 'QUICK' | 'STANDARD' | 'DETAILED';
      config: Record<string, unknown>;
    };
    teams: Array<{ teamId: string; name: string; shortName: string; colour?: string }>;
    participants: Array<{
      participantId: string;
      displayName: string;
      teamId: string;
      role?: string;
      isGuest?: boolean;
      isMinor?: boolean;
      removed?: boolean;
      anonymised?: boolean;
    }>;
  };
  scoreboard: Record<string, unknown>;
  scorecard: Record<string, unknown>;
  timeline: Array<{
    seq: number;
    type: string;
    timestamp: string;
    periodOrInnings?: string | number;
    data: Record<string, unknown>;
    message?: { key: string; params: Record<string, unknown> };
  }>;
  participantStats: Record<string, unknown>;
  summary?: { key: string; params: Record<string, unknown> };
  legalActions?: LegalActionsResult;
}

export function generateClientEventId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `evt-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function isRetryableNetworkOrServerError(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  if (!err || typeof err !== 'object') return true;
  const anyErr = err as { statusCode?: number; status?: number; code?: string; name?: string };
  if (anyErr.code === 'NETWORK_ERROR') return true;
  const status = anyErr.statusCode ?? anyErr.status;
  if (status === undefined || status === 0) return true; // network/ApiError(0)/timeout
  return status >= 500 || status === 429 || status === 408;
}

export interface UseScoringControllerOptions {
  matchId: string;
  canScore: boolean;
  canCorrect: boolean;
  readOnlyPreview?: boolean;
  maxRetryMs?: number;
}

export function useScoringController({
  matchId,
  canScore,
  readOnlyPreview = false,
  maxRetryMs = 30_000,
}: UseScoringControllerOptions) {
  const [detail, setDetail] = useState<MatchPadDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadStatus, setLoadStatus] = useState<number | undefined>(undefined);

  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator === 'undefined' ? true : navigator.onLine,
  );
  const [pendingItem, setPendingItem] = useState<PendingTimelineItem | null>(null);
  const [ruleError, setRuleError] = useState<{
    message: string;
    conflictingSeqs?: number[];
  } | null>(null);
  const [staleNotice, setStaleNotice] = useState<string | null>(null);
  const [redoCandidate, setRedoCandidate] = useState<RedoableUndoneEvent | null>(null);

  const [lease, setLease] = useState<LeaseState>({
    isHolder: false,
    holderUserId: null,
    expiresAt: null,
    secondsRemaining: 0,
    claiming: false,
    takeoverRequiredReason: false,
    displacedNotice: null,
  });

  const retryTimerRef = useRef<number | null>(null);
  const activeRetryStartRef = useRef<number | null>(null);
  const lastSubmittedRef = useRef<{
    eventId: string;
    type: string;
    payload: Record<string, unknown>;
    expectedSeq: number;
  } | null>(null);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (retryTimerRef.current !== null) {
        window.clearTimeout(retryTimerRef.current);
      }
    };
  }, []);

  // Online / Offline listeners
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const buildLookups = useCallback((d: MatchPadDetail | null): NameLookupMaps => {
    if (!d?.match) return {};
    const teams: Record<string, string> = {};
    for (const t of d.match.teams || []) teams[t.teamId] = t.shortName || t.name;
    const participants: Record<string, string> = {};
    for (const p of d.match.participants || []) participants[p.participantId] = p.displayName;
    return { teams, participants };
  }, []);

  const refreshMatch = useCallback(async () => {
    if (!matchId || matchId.startsWith('demo-')) return null;
    try {
      const data = (await getScoringApi().getOwnerMatch(matchId)) as MatchPadDetail;
      if (!isMountedRef.current) return null;
      setDetail(data);
      setLoadError(null);
      setLoadStatus(undefined);
      return data;
    } catch (err: unknown) {
      if (!isMountedRef.current) return null;
      const parsed = formatApiErrorForScorer(err);
      setLoadError(parsed.message);
      setLoadStatus(parsed.status);
      return null;
    } finally {
      if (isMountedRef.current) setLoading(false);
    }
  }, [matchId]);

  useEffect(() => {
    refreshMatch();
  }, [refreshMatch]);

  // Lease Claim & 20s Heartbeat
  const claimOrRenewLease = useCallback(async () => {
    if (!matchId || matchId.startsWith('demo-') || !canScore || readOnlyPreview) return false;
    setLease(prev => ({ ...prev, claiming: true }));
    try {
      const res = (await getScoringApi().claimScorerLease(matchId)) as {
        holderUserId: string;
        expiresAt: string;
        leaseSeconds: number;
      };
      if (!isMountedRef.current) return false;
      const secs = Math.max(0, Math.round((new Date(res.expiresAt).getTime() - Date.now()) / 1000));
      setLease({
        isHolder: true,
        holderUserId: res.holderUserId,
        expiresAt: res.expiresAt,
        secondsRemaining: secs || res.leaseSeconds || 60,
        claiming: false,
        takeoverRequiredReason: false,
        displacedNotice: null,
      });
      return true;
    } catch (err: unknown) {
      if (!isMountedRef.current) return false;
      const anyErr = err as { details?: { holderUserId?: string; expiresAt?: string } };
      const code = extractApiErrorCode(err);
      if (isHttpStatusError(err, 409) || code === 'SCORER_LEASE_HELD') {
        const exp = anyErr?.details?.expiresAt || null;
        const secs = exp
          ? Math.max(0, Math.round((new Date(exp).getTime() - Date.now()) / 1000))
          : 0;
        setLease(prev => ({
          ...prev,
          isHolder: false,
          holderUserId: anyErr?.details?.holderUserId || prev.holderUserId,
          expiresAt: exp,
          secondsRemaining: secs,
          claiming: false,
        }));
      } else {
        setLease(prev => ({ ...prev, claiming: false }));
      }
      return false;
    }
  }, [matchId, canScore, readOnlyPreview]);

  const matchStatus = detail?.match?.status;
  useEffect(() => {
    if (!matchStatus || readOnlyPreview || !canScore || matchId.startsWith('demo-')) return;
    if (matchStatus === 'COMPLETED' || matchStatus === 'ABANDONED' || matchStatus === 'CANCELLED') {
      setLease(prev => ({ ...prev, isHolder: false }));
      return;
    }

    claimOrRenewLease();
    const hb = window.setInterval(() => {
      if (isOnline) claimOrRenewLease();
    }, 20_000);

    return () => {
      window.clearInterval(hb);
      if (!matchId.startsWith('demo-') && canScore) {
        getScoringApi()
          .releaseScorerLease(matchId)
          .catch(() => {});
      }
    };
  }, [matchStatus, matchId, canScore, readOnlyPreview, isOnline, claimOrRenewLease]);

  // Countdown tick for lease display
  useEffect(() => {
    if (!lease.expiresAt) return;
    const t = window.setInterval(() => {
      setLease(prev => {
        if (!prev.expiresAt) return prev;
        const secs = Math.max(
          0,
          Math.round((new Date(prev.expiresAt).getTime() - Date.now()) / 1000),
        );
        return { ...prev, secondsRemaining: secs, isHolder: secs > 0 ? prev.isHolder : false };
      });
    }, 1000);
    return () => window.clearInterval(t);
  }, [lease.expiresAt]);

  // Realtime SSE listener (displaced lease takeover + opponent updates)
  const shareOrMatchId = detail?.match?.shareToken || matchId;
  const currentLastSeq = detail?.match?.lastSeq ?? 0;
  const hasMatchLoaded = Boolean(detail?.match);
  useEffect(() => {
    if (
      !hasMatchLoaded ||
      !shareOrMatchId ||
      matchId.startsWith('demo-') ||
      typeof EventSource === 'undefined'
    ) {
      return;
    }
    const baseUrl = process.env.NEXT_PUBLIC_API_URL || 'https://server.turfhub.lfvs.in/v1';
    const es = new EventSource(getScoringApi().getStreamUrl(shareOrMatchId, baseUrl));
    es.onmessage = evt => {
      try {
        const msg = JSON.parse(evt.data);
        if (msg?.kind === 'LEASE_TAKEOVER') {
          setLease(prev => {
            if (prev.holderUserId && msg.previousHolderUserId === prev.holderUserId) {
              return {
                ...prev,
                isHolder: false,
                holderUserId: msg.newHolderUserId || null,
                displacedNotice: `Another manager took over scoring${
                  msg.reason ? ` (${msg.reason})` : ''
                }. Your pad is now read-only.`,
              };
            }
            return prev;
          });
          refreshMatch();
        } else if (msg?.seq && msg.seq > currentLastSeq) {
          refreshMatch();
        }
      } catch {
        // ignore heartbeat/non-JSON comments
      }
    };
    return () => es.close();
  }, [hasMatchLoaded, shareOrMatchId, currentLastSeq, matchId, refreshMatch]);

  const forceTakeover = useCallback(
    async (reason: string) => {
      if (!matchId || reason.trim().length < 3) return false;
      const res = (await getScoringApi().takeoverScorerLease(matchId, {
        reason: reason.trim(),
      })) as {
        lease: { holderUserId: string; expiresAt: string; leaseSeconds: number };
      };
      const secs = Math.max(
        0,
        Math.round((new Date(res.lease.expiresAt).getTime() - Date.now()) / 1000),
      );
      setLease({
        isHolder: true,
        holderUserId: res.lease.holderUserId,
        expiresAt: res.lease.expiresAt,
        secondsRemaining: secs || res.lease.leaseSeconds || 60,
        claiming: false,
        takeoverRequiredReason: false,
        displacedNotice: null,
      });
      await refreshMatch();
      return true;
    },
    [matchId, refreshMatch],
  );

  // Idempotent, double-tap-locked, retry-safe event dispatch
  const dispatchWithRetry = useCallback(
    async (
      eventId: string,
      type: string,
      payload: Record<string, unknown>,
      expectedSeq: number,
      attempt = 0,
    ): Promise<boolean> => {
      if (retryTimerRef.current !== null) {
        window.clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
      if (attempt === 0) {
        activeRetryStartRef.current = Date.now();
      }
      lastSubmittedRef.current = { eventId, type, payload, expectedSeq };
      setRuleError(null);
      setStaleNotice(null);
      setPendingItem({
        eventId,
        type,
        payload,
        recordedAt: new Date().toISOString(),
        status: attempt > 0 ? 'retrying' : 'pending',
        retryAttempt: attempt,
      });

      try {
        await getScoringApi().appendEvent(matchId, {
          eventId,
          expectedSeq,
          type,
          payload,
          recordedAt: new Date().toISOString(),
        });
        await refreshMatch();
        if (isMountedRef.current) {
          setPendingItem(null);
          activeRetryStartRef.current = null;
          lastSubmittedRef.current = null;
        }
        return true;
      } catch (err: unknown) {
        if (!isMountedRef.current) return false;

        // 409 STALE_SEQ -> refresh missed events & NEVER auto-replay onto changed state
        if (isHttpStatusError(err, 409) && extractApiErrorCode(err) === 'STALE_SEQ') {
          setPendingItem(null);
          activeRetryStartRef.current = null;
          lastSubmittedRef.current = null;
          await refreshMatch();
          setStaleNotice(
            'Another scorer updated the match first. Scoreboard refreshed — please review and tap again if needed.',
          );
          return false;
        }

        // 403 lease displaced -> switch read-only immediately
        if (isHttpStatusError(err, 403) && extractApiErrorCode(err) === 'SCORER_LEASE_REQUIRED') {
          setPendingItem(null);
          activeRetryStartRef.current = null;
          lastSubmittedRef.current = null;
          setLease(prev => ({
            ...prev,
            isHolder: false,
            displacedNotice: 'Your scorer lock expired or was taken over. Pad is now read-only.',
          }));
          return false;
        }

        // 422 / 400 validation or rule error -> show clear message, keep pad usable
        if (isHttpStatusError(err, 422) || isHttpStatusError(err, 400)) {
          const parsed = formatApiErrorForScorer(err, buildLookups(detail));
          setPendingItem(null);
          activeRetryStartRef.current = null;
          lastSubmittedRef.current = null;
          setRuleError({ message: parsed.message, conflictingSeqs: parsed.conflictingSeqs });
          return false;
        }

        // Retryable network/server error -> exponential backoff up to maxRetryMs (30s default)
        const elapsed = Date.now() - (activeRetryStartRef.current ?? Date.now());
        if (isRetryableNetworkOrServerError(err) && elapsed < maxRetryMs) {
          const delayMs = Math.min(4000, 500 * Math.pow(2, attempt));
          setPendingItem({
            eventId,
            type,
            payload,
            recordedAt: new Date().toISOString(),
            status: 'retrying',
            retryAttempt: attempt + 1,
          });
          return new Promise<boolean>(resolve => {
            retryTimerRef.current = window.setTimeout(() => {
              dispatchWithRetry(eventId, type, payload, expectedSeq, attempt + 1).then(resolve);
            }, delayMs);
          });
        }

        // Retry window exhausted: keep pending item in 'failed' state so scorer can retry SAME eventId
        const parsed = formatApiErrorForScorer(err, buildLookups(detail));
        setPendingItem({
          eventId,
          type,
          payload,
          recordedAt: new Date().toISOString(),
          status: 'failed',
          retryAttempt: attempt,
          errorMessage: parsed.message || 'Network timeout after 30s. Tap Retry to send safely.',
        });
        return false;
      }
    },
    [matchId, refreshMatch, buildLookups, detail, maxRetryMs],
  );

  const sendEvent = useCallback(
    async (type: string, payload: Record<string, unknown> = {}): Promise<boolean> => {
      if (!detail?.match) return false;
      if (!isOnline || pendingItem !== null) return false;
      const eventId = generateClientEventId();
      const expectedSeq = detail.match.lastSeq ?? 0;
      setRedoCandidate(null);
      return dispatchWithRetry(eventId, type, payload, expectedSeq, 0);
    },
    [detail?.match, isOnline, pendingItem, dispatchWithRetry],
  );

  const retryFailedTap = useCallback(async (): Promise<boolean> => {
    const saved = lastSubmittedRef.current;
    if (!saved) return false;
    return dispatchWithRetry(saved.eventId, saved.type, saved.payload, saved.expectedSeq, 0);
  }, [dispatchWithRetry]);

  const discardFailedTap = useCallback(() => {
    if (retryTimerRef.current !== null) {
      window.clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
    activeRetryStartRef.current = null;
    lastSubmittedRef.current = null;
    setPendingItem(null);
  }, []);

  const lifecycleAction = useCallback(
    async (
      action: 'start' | 'pause' | 'resume' | 'end' | 'abandon',
      reason?: string,
    ): Promise<boolean> => {
      if (!detail?.match || !isOnline || pendingItem !== null) return false;
      setRuleError(null);
      try {
        const api = getScoringApi();
        const payload = { expectedSeq: detail.match.lastSeq, ...(reason ? { reason } : {}) };
        if (action === 'start') await api.startMatch(matchId, payload);
        else if (action === 'pause') await api.pauseMatch(matchId, payload);
        else if (action === 'resume') await api.resumeMatch(matchId, payload);
        else if (action === 'end') await api.endMatch(matchId, payload);
        else if (action === 'abandon')
          await api.abandonMatch(matchId, { ...payload, reason: reason || 'Abandoned by scorer' });
        await refreshMatch();
        return true;
      } catch (err: unknown) {
        const parsed = formatApiErrorForScorer(err, buildLookups(detail));
        setRuleError({ message: parsed.message, conflictingSeqs: parsed.conflictingSeqs });
        if (isHttpStatusError(err, 409)) await refreshMatch();
        return false;
      }
    },
    [detail, matchId, isOnline, pendingItem, refreshMatch, buildLookups],
  );

  const undoEvents = useCallback(
    async (opts: {
      targetSeq?: number;
      count?: number;
      reason?: string;
      lastLabel?: string;
      lastOriginalEvent?: { type: string; payload: Record<string, unknown> };
    }): Promise<boolean> => {
      if (!detail?.match || !isOnline || pendingItem !== null) return false;
      setRuleError(null);
      try {
        await getScoringApi().undoMatch(matchId, {
          targetSeq: opts.targetSeq,
          count: opts.count ?? (opts.targetSeq ? undefined : 1),
          reason: opts.reason,
          expectedSeq: detail.match.lastSeq,
        });
        await refreshMatch();
        if (opts.lastOriginalEvent && (opts.count ?? 1) === 1) {
          setRedoCandidate({
            type: opts.lastOriginalEvent.type,
            payload: opts.lastOriginalEvent.payload,
            label: opts.lastLabel || opts.lastOriginalEvent.type,
            undoneAtMs: Date.now(),
          });
        }
        return true;
      } catch (err: unknown) {
        const parsed = formatApiErrorForScorer(err, buildLookups(detail));
        setRuleError({ message: parsed.message, conflictingSeqs: parsed.conflictingSeqs });
        if (isHttpStatusError(err, 409)) await refreshMatch();
        return false;
      }
    },
    [detail, matchId, isOnline, pendingItem, refreshMatch, buildLookups],
  );

  const redoUndone = useCallback(async (): Promise<boolean> => {
    if (!redoCandidate) return false;
    const { type, payload } = redoCandidate;
    setRedoCandidate(null);
    // Redo ALWAYS sends a brand-new eventId (never reuses undone event's id)
    return sendEvent(type, payload);
  }, [redoCandidate, sendEvent]);

  const clearRedo = useCallback(() => setRedoCandidate(null), []);

  const canInteractWithPad =
    Boolean(detail?.match) &&
    !readOnlyPreview &&
    canScore &&
    lease.isHolder &&
    isOnline &&
    pendingItem === null;

  return {
    detail,
    loading,
    loadError,
    loadStatus,
    isOnline,
    pendingItem,
    ruleError,
    clearRuleError: () => setRuleError(null),
    staleNotice,
    clearStaleNotice: () => setStaleNotice(null),
    lease,
    claimOrRenewLease,
    forceTakeover,
    redoCandidate,
    clearRedo,
    sendEvent,
    retryFailedTap,
    discardFailedTap,
    lifecycleAction,
    undoEvents,
    redoUndone,
    refreshMatch,
    canInteractWithPad,
  };
}
