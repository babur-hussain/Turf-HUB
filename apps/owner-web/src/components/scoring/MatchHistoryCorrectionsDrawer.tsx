'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, History, RotateCcw, ShieldAlert, Wrench } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { ScoringBottomSheet } from './ScoringSheetPrimitives';
import { getScoringApi } from '@/lib/scoring/api';
import { formatApiErrorForScorer } from '@/lib/scoring/message-catalog';
import type { MatchPadDetail } from '@/lib/scoring/sync';

export interface HistoryEventRow {
  seq: number;
  eventId: string;
  type: string;
  payload: Record<string, unknown>;
  recordedAt: string;
  replacesSeq: number | null;
  isVoided: boolean;
  voidedBySeq: number | null;
  replacedBySeq: number | null;
  correctionReason: string | null;
}

const OWNER_CORRECTION_WINDOW_MS = 24 * 60 * 60 * 1000;

export function isWithinOwnerCorrectionWindow(match: MatchPadDetail['match']): boolean {
  if (
    match.status !== 'COMPLETED' &&
    match.status !== 'ABANDONED' &&
    match.status !== 'CANCELLED'
  ) {
    return true;
  }
  if (!match.endedAt) return true;
  const endedMs = Date.parse(match.endedAt);
  if (!Number.isFinite(endedMs)) return true;
  return Date.now() - endedMs <= OWNER_CORRECTION_WINDOW_MS;
}

interface MatchHistoryCorrectionsDrawerProps {
  open: boolean;
  onClose: () => void;
  matchId: string;
  detail: MatchPadDetail;
  canCorrect: boolean;
  onCorrected: () => Promise<unknown>;
}

export function MatchHistoryCorrectionsDrawer({
  open,
  onClose,
  matchId,
  detail,
  canCorrect,
  onCorrected,
}: MatchHistoryCorrectionsDrawerProps) {
  const [events, setEvents] = useState<HistoryEventRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [nextCursor, setNextCursor] = useState<number | undefined>(undefined);

  const [selectedSeqs, setSelectedSeqs] = useState<number[]>([]);
  const [correctionReason, setCorrectionReason] = useState('');
  const [replaceSeq, setReplaceSeq] = useState<number | ''>('');
  const [replaceType, setReplaceType] = useState('');
  const [replacePayloadJson, setReplacePayloadJson] = useState('{}');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [conflictSeqs, setConflictSeqs] = useState<number[]>([]);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const loadPage = useCallback(
    async (cursor?: number) => {
      if (!matchId || matchId.startsWith('demo-')) return;
      setLoading(true);
      setErrorMsg(null);
      try {
        const res = (await getScoringApi().listOwnerMatchEvents(matchId, {
          cursor,
          limit: 30,
        })) as {
          data?: HistoryEventRow[];
          meta?: { hasMore?: boolean; nextCursor?: number };
        };
        const rows = Array.isArray(res?.data) ? res.data : [];
        setEvents(prev => (cursor ? [...prev, ...rows] : rows));
        setHasMore(Boolean(res?.meta?.hasMore));
        setNextCursor(res?.meta?.nextCursor);
      } catch (err: unknown) {
        const parsed = formatApiErrorForScorer(err);
        setErrorMsg(parsed.message);
      } finally {
        setLoading(false);
      }
    },
    [matchId],
  );

  useEffect(() => {
    if (open) {
      setSelectedSeqs([]);
      setConflictSeqs([]);
      setSuccessMsg(null);
      loadPage(undefined);
    }
  }, [open, loadPage]);

  const withinOwnerWindow = isWithinOwnerCorrectionWindow(detail.match);
  const canSubmitCorrection = canCorrect && withinOwnerWindow && !matchId.startsWith('demo-');

  const toggleSeq = (seq: number) => {
    setConflictSeqs([]);
    setSelectedSeqs(prev => (prev.includes(seq) ? prev.filter(s => s !== seq) : [...prev, seq]));
  };

  const handleSubmitCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmitCorrection || selectedSeqs.length === 0 || correctionReason.trim().length < 3) {
      return;
    }

    let replacements:
      Array<{ replacesSeq: number; type: string; payload: Record<string, unknown> }> | undefined;

    if (replaceSeq !== '' && replaceType.trim()) {
      try {
        const parsedPayload = JSON.parse(replacePayloadJson || '{}') as Record<string, unknown>;
        replacements = [
          {
            replacesSeq: Number(replaceSeq),
            type: replaceType.trim(),
            payload: parsedPayload,
          },
        ];
      } catch {
        setErrorMsg('Replacement payload must be valid JSON.');
        return;
      }
    }

    setSubmitting(true);
    setErrorMsg(null);
    setConflictSeqs([]);
    setSuccessMsg(null);
    try {
      await getScoringApi().correctMatch(matchId, {
        voidSeqs: selectedSeqs,
        reason: correctionReason.trim(),
        ...(replacements ? { replacements } : {}),
        expectedSeq: detail.match.lastSeq,
      });
      setSelectedSeqs([]);
      setCorrectionReason('');
      setReplaceSeq('');
      setReplaceType('');
      setReplacePayloadJson('{}');
      setSuccessMsg('Scoreboard replayed cleanly and correction saved.');
      await onCorrected();
      await loadPage(undefined);
    } catch (err: unknown) {
      const parsed = formatApiErrorForScorer(err);
      setErrorMsg(parsed.message);
      setConflictSeqs(parsed.conflictingSeqs || []);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ScoringBottomSheet
      open={open}
      onClose={onClose}
      title={`Event History & Corrections · Rev #${detail.match.revision || 1}`}
    >
      <div className="space-y-4">
        {/* RBAC / Time-Window Guard Notices */}
        {!canCorrect && (
          <div className="rounded-xl border border-border bg-muted/60 p-3 text-xs font-semibold text-muted-foreground flex items-start gap-2">
            <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" />
            <span>
              Event voiding and replacements require Owner or Manager permissions. Staff accounts
              can view the audit history below.
            </span>
          </div>
        )}

        {canCorrect && !withinOwnerWindow && (
          <div
            data-testid="correction-window-closed"
            className="rounded-xl border border-amber-500/60 bg-amber-500/10 p-3 text-xs font-bold flex items-start gap-2"
          >
            <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
            <span>
              Owner post-match correction window has closed. Request an Admin correction instead.
            </span>
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="rounded-xl border border-destructive/60 bg-destructive/10 p-3 text-xs font-bold text-destructive space-y-1"
          >
            <div>{errorMsg}</div>
            {conflictSeqs.length > 0 && (
              <div className="scoring-tabular">
                Conflicting downstream sequence(s): #{conflictSeqs.join(', #')}
              </div>
            )}
          </div>
        )}

        {successMsg && (
          <div className="rounded-xl border border-emerald-500/50 bg-emerald-500/10 p-3 text-xs font-bold text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        {/* Paginated Full Match Event History */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs font-extrabold text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <History className="h-3.5 w-3.5" /> Recorded events ({events.length})
            </span>
            <span className="scoring-tabular">Head Seq #{detail.match.lastSeq}</span>
          </div>

          <div className="max-h-64 overflow-y-auto border border-border rounded-xl divide-y divide-border/70">
            {loading && events.length === 0 ? (
              <div className="p-4 text-xs text-muted-foreground text-center">Loading events…</div>
            ) : events.length === 0 ? (
              <div className="p-4 text-xs text-muted-foreground text-center">
                No persisted events yet.
              </div>
            ) : (
              events.map(ev => {
                const isSelected = selectedSeqs.includes(ev.seq);
                const isConflict = conflictSeqs.includes(ev.seq);
                const canToggle = canSubmitCorrection && !ev.isVoided && ev.type !== 'EVENT_VOIDED';
                return (
                  <div
                    key={ev.seq}
                    data-history-seq={ev.seq}
                    className={`p-2.5 text-xs flex items-start gap-2.5 ${
                      isConflict
                        ? 'bg-destructive/15 border-l-4 border-l-destructive'
                        : ev.isVoided
                          ? 'opacity-50 bg-muted/40'
                          : isSelected
                            ? 'bg-primary/10'
                            : ''
                    }`}
                  >
                    {canToggle && (
                      <input
                        type="checkbox"
                        checked={isSelected}
                        aria-label={`Select event #${ev.seq} to void`}
                        onChange={() => toggleSeq(ev.seq)}
                        className="mt-0.5 h-4 w-4 rounded border-input"
                      />
                    )}
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="scoring-tabular font-mono font-bold">
                          #{ev.seq} · {ev.type}
                        </span>
                        {ev.isVoided && (
                          <span className="px-1.5 py-0.5 rounded bg-muted text-[10px] font-extrabold inline-flex items-center gap-1">
                            <RotateCcw className="h-3 w-3" /> VOIDED
                          </span>
                        )}
                        {ev.replacesSeq !== null && (
                          <span className="px-1.5 py-0.5 rounded bg-primary/15 text-primary text-[10px] font-bold">
                            Replaces #{ev.replacesSeq}
                          </span>
                        )}
                      </div>
                      <pre className="text-[11px] text-muted-foreground font-mono truncate">
                        {JSON.stringify(ev.payload)}
                      </pre>
                      {ev.correctionReason && (
                        <div className="text-[11px] text-amber-700 dark:text-amber-300 font-semibold">
                          Reason: {ev.correctionReason}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {hasMore && nextCursor !== undefined && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={loading}
              onClick={() => loadPage(nextCursor)}
              className="w-full min-h-[40px] rounded-xl text-xs font-bold"
            >
              Load older events…
            </Button>
          )}
        </div>

        {/* Void & Replace Form */}
        {canSubmitCorrection && selectedSeqs.length > 0 && (
          <form
            onSubmit={handleSubmitCorrection}
            className="rounded-xl border-2 border-primary/50 bg-primary/5 p-3.5 space-y-3"
          >
            <div className="flex items-center gap-2 text-xs font-extrabold">
              <Wrench className="h-4 w-4 text-primary" />
              <span>
                Void {selectedSeqs.length} event(s): #{selectedSeqs.join(', #')}
              </span>
            </div>

            <p className="text-[11px] text-muted-foreground">
              The engine will replay all remaining events to verify integrity before saving. Any
              downstream state conflicts will be highlighted for you to review.
            </p>

            <div className="space-y-1">
              <label className="text-xs font-bold">Correction reason (mandatory)</label>
              <Input
                value={correctionReason}
                onChange={e => setCorrectionReason(e.target.value)}
                placeholder="e.g. Wrong batter attributed on over 3.2"
                minLength={3}
                required
                className="min-h-[42px] text-xs"
              />
            </div>

            <div className="space-y-1.5 pt-1 border-t border-border/60">
              <label className="text-xs font-bold block">Optional replacement event</label>
              <div className="grid grid-cols-2 gap-2">
                <select
                  aria-label="Replace sequence"
                  value={replaceSeq}
                  onChange={e => {
                    const seqVal = e.target.value ? Number(e.target.value) : '';
                    setReplaceSeq(seqVal);
                    if (seqVal !== '') {
                      const found = events.find(ev => ev.seq === seqVal);
                      if (found) {
                        setReplaceType(found.type);
                        setReplacePayloadJson(JSON.stringify(found.payload, null, 2));
                      }
                    }
                  }}
                  className="min-h-[40px] rounded-lg border border-input bg-background px-2 text-xs"
                >
                  <option value="">Void only (no replacement)</option>
                  {selectedSeqs.map(s => (
                    <option key={s} value={s}>
                      Replace #{s}
                    </option>
                  ))}
                </select>
                {replaceSeq !== '' && (
                  <Input
                    value={replaceType}
                    onChange={e => setReplaceType(e.target.value)}
                    placeholder="Event type"
                    className="min-h-[40px] text-xs font-mono"
                  />
                )}
              </div>
              {replaceSeq !== '' && (
                <textarea
                  rows={3}
                  value={replacePayloadJson}
                  onChange={e => setReplacePayloadJson(e.target.value)}
                  className="w-full rounded-lg border border-input bg-background p-2 font-mono text-xs"
                  aria-label="Replacement payload JSON"
                />
              )}
            </div>

            <Button
              type="submit"
              disabled={submitting || correctionReason.trim().length < 3}
              className="w-full min-h-[48px] rounded-xl font-extrabold"
            >
              {submitting ? 'Replaying & Saving…' : 'Preview & Apply Correction'}
            </Button>
          </form>
        )}
      </div>
    </ScoringBottomSheet>
  );
}
