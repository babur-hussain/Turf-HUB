'use client';

import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  Copy,
  Download,
  KeyRound,
  Lock,
  MessageCircle,
  Printer,
  RefreshCw,
  Share2,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { ConfirmDangerSheet, ScoringBottomSheet } from './ScoringSheetPrimitives';
import { OverlayUrlBuilder } from '@/components/live/OverlayUrlBuilder';
import { getScoringApi } from '@/lib/scoring/api';
import { formatApiErrorForScorer } from '@/lib/scoring/message-catalog';
import type { MatchPadDetail } from '@/lib/scoring/sync';

interface MatchShareAndClaimsPanelProps {
  open: boolean;
  onClose: () => void;
  matchId: string;
  detail: MatchPadDetail;
  canScore: boolean;
  onUpdated: () => Promise<unknown>;
}

const VISIBILITY_OPTIONS: Array<{
  value: 'PRIVATE' | 'PARTICIPANTS' | 'LINK' | 'PUBLIC';
  label: string;
  desc: string;
}> = [
  { value: 'PRIVATE', label: 'Private', desc: 'Only your venue staff can view' },
  { value: 'PARTICIPANTS', label: 'Participants only', desc: 'Claimed players and venue staff' },
  { value: 'LINK', label: 'Anyone with link', desc: 'Hidden from browse; open via shared QR/URL' },
  { value: 'PUBLIC', label: 'Public turf feed', desc: 'Listed on live turf scores (if allowed)' },
];

export function buildZeroPiiShareUrl(shareTokenOrId: string): string {
  const base =
    typeof window !== 'undefined'
      ? window.location.origin
      : process.env.NEXT_PUBLIC_APP_URL || 'https://www.turfhost.tech';
  return `${base}/matches/${encodeURIComponent(shareTokenOrId)}`;
}

export function buildZeroPiiWhatsAppHref(detail: MatchPadDetail, shareUrl: string): string {
  const t1 = detail.match.teams[0]?.name || 'Team A';
  const t2 = detail.match.teams[1]?.name || 'Team B';
  // Strictly zero PII (never attach player phones or full emails)
  const text = `Follow live score: ${t1} vs ${t2} — ${shareUrl}`;
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

export function MatchShareAndClaimsPanel({
  open,
  onClose,
  matchId,
  detail,
  canScore,
  onUpdated,
}: MatchShareAndClaimsPanelProps) {
  const [shareToken, setShareToken] = useState(detail.match.shareToken || matchId);
  const [visibility, setVisibility] = useState(detail.match.visibility || 'LINK');
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [rotateConfirmOpen, setRotateConfirmOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Add guest participant (never phone)
  const [guestName, setGuestName] = useState('');
  const [guestTeamId, setGuestTeamId] = useState(detail.match.teams[0]?.teamId || '');

  // One-time claim code modal state
  const [issuedClaim, setIssuedClaim] = useState<{
    participantId: string;
    displayName: string;
    code: string;
    qrDataUrl: string;
    expiresAt: string;
  } | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  useEffect(() => {
    setShareToken(detail.match.shareToken || matchId);
    setVisibility(detail.match.visibility || 'LINK');
  }, [detail.match.shareToken, detail.match.visibility, matchId]);

  const shareUrl = buildZeroPiiShareUrl(shareToken);
  const waHref = buildZeroPiiWhatsAppHref(detail, shareUrl);

  useEffect(() => {
    if (!open || !shareUrl) return;
    QRCode.toDataURL(shareUrl, { width: 220, margin: 1 })
      .then(url => setQrDataUrl(url))
      .catch(() => setQrDataUrl(''));
  }, [open, shareUrl]);

  const handleVisibilityChange = async (
    nextVis: 'PRIVATE' | 'PARTICIPANTS' | 'LINK' | 'PUBLIC',
  ) => {
    if (!canScore || matchId.startsWith('demo-')) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      await getScoringApi().updateOwnerMatch(matchId, { visibility: nextVis });
      setVisibility(nextVis);
      await onUpdated();
    } catch (err: unknown) {
      setErrorMsg(formatApiErrorForScorer(err).message);
    } finally {
      setBusy(false);
    }
  };

  const handleRotateLink = async () => {
    if (!canScore || matchId.startsWith('demo-')) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = (await getScoringApi().rotateShareLink(matchId)) as { shareToken?: string };
      if (res?.shareToken) setShareToken(res.shareToken);
      setRotateConfirmOpen(false);
      await onUpdated();
    } catch (err: unknown) {
      setErrorMsg(formatApiErrorForScorer(err).message);
    } finally {
      setBusy(false);
    }
  };

  const handleAddParticipant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!guestName.trim() || !guestTeamId || matchId.startsWith('demo-')) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      await getScoringApi().addParticipant(matchId, {
        participantId: `guest-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        displayName: guestName.trim(),
        teamId: guestTeamId,
        isGuest: true,
      });
      setGuestName('');
      await onUpdated();
    } catch (err: unknown) {
      setErrorMsg(formatApiErrorForScorer(err).message);
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateClaimCode = async (participantId: string, displayName: string) => {
    if (!canScore || matchId.startsWith('demo-')) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = (await getScoringApi().generateClaimCode(matchId, participantId)) as {
        code: string;
        qrPayload?: string;
        expiresAt: string;
      };
      const qr = await QRCode.toDataURL(res.qrPayload || res.code, { width: 180, margin: 1 }).catch(
        () => '',
      );
      setIssuedClaim({
        participantId,
        displayName,
        code: res.code,
        qrDataUrl: qr,
        expiresAt: res.expiresAt,
      });
      setCopiedCode(false);
    } catch (err: unknown) {
      setErrorMsg(formatApiErrorForScorer(err).message);
    } finally {
      setBusy(false);
    }
  };

  const activeParticipants = (detail.match.participants || []).filter(p => !p.removed);

  return (
    <ScoringBottomSheet open={open} onClose={onClose} title="Share live scoreboard & claim codes">
      <div className="space-y-5">
        {errorMsg && (
          <div
            role="alert"
            className="rounded-xl border border-destructive/60 bg-destructive/10 p-3 text-xs font-bold text-destructive"
          >
            {errorMsg}
          </div>
        )}

        {/* Section 1: Visibility & Zero-PII Share Link + Client-side QR */}
        <section className="space-y-3 rounded-xl border border-border p-3.5 bg-background/50">
          <div className="flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-muted-foreground">
            <Share2 className="h-4 w-4" />
            <span>Scoreboard sharing</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {VISIBILITY_OPTIONS.map(opt => (
              <button
                key={opt.value}
                type="button"
                disabled={!canScore || busy}
                onClick={() => handleVisibilityChange(opt.value)}
                className={`p-2.5 rounded-xl border text-left transition-colors ${
                  visibility === opt.value
                    ? 'border-primary bg-primary/10'
                    : 'border-border hover:bg-muted/60'
                }`}
              >
                <div className="text-xs font-extrabold flex items-center gap-1.5">
                  {opt.value === 'PRIVATE' && <Lock className="h-3.5 w-3.5" />}
                  {opt.label}
                </div>
                <div className="text-[11px] text-muted-foreground">{opt.desc}</div>
              </button>
            ))}
          </div>

          {visibility !== 'PRIVATE' && (
            <div className="flex flex-col sm:flex-row items-center gap-4 pt-2 border-t border-border/60">
              {qrDataUrl && (
                <div className="shrink-0 p-2 rounded-xl bg-white border border-border text-center space-y-1">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={qrDataUrl}
                    alt="Match scoreboard QR code"
                    width={132}
                    height={132}
                    className="rounded"
                  />
                  <a
                    href={qrDataUrl}
                    download={`turfhub-match-${matchId}.png`}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-800 hover:underline"
                  >
                    <Download className="h-3 w-3" /> Save QR
                  </a>
                </div>
              )}

              <div className="flex-1 min-w-0 w-full space-y-2">
                <div className="text-xs font-bold">Shareable link (zero PII)</div>
                <div className="flex gap-2">
                  <Input
                    readOnly
                    value={shareUrl}
                    aria-label="Share URL"
                    className="min-h-[40px] text-xs font-mono"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      navigator.clipboard?.writeText(shareUrl);
                      setCopiedUrl(true);
                      setTimeout(() => setCopiedUrl(false), 2000);
                    }}
                    className="min-h-[40px] px-3 shrink-0 text-xs font-bold gap-1"
                  >
                    {copiedUrl ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                    <span>{copiedUrl ? 'Copied' : 'Copy'}</span>
                  </Button>
                </div>

                <div className="flex flex-wrap gap-2">
                  <a
                    href={waHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-xl bg-emerald-600 text-white hover:bg-emerald-700 text-xs font-bold"
                  >
                    <MessageCircle className="h-4 w-4" />
                    <span>Share on WhatsApp</span>
                  </a>
                  {canScore && (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setRotateConfirmOpen(true)}
                      className="min-h-[40px] px-3 rounded-xl text-xs font-bold gap-1.5"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      <span>Rotate link</span>
                    </Button>
                  )}
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Section 1b: Stream Overlay URL Builder */}
        <OverlayUrlBuilder shareTokenOrId={shareToken} />

        {/* Section 2: Roster & One-Time Participant Claim Codes */}
        <section className="space-y-3 rounded-xl border border-border p-3.5 bg-background/50">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-muted-foreground">
              <KeyRound className="h-4 w-4" /> Player 1-time claim codes
            </span>
            <span className="text-[11px] text-muted-foreground">Minor names auto-masked</span>
          </div>

          {canScore && (
            <form onSubmit={handleAddParticipant} className="flex flex-wrap gap-2">
              <Input
                value={guestName}
                onChange={e => setGuestName(e.target.value)}
                placeholder="Add guest player (name only, never phone)"
                className="flex-1 min-w-[180px] min-h-[40px] text-xs"
              />
              <select
                value={guestTeamId}
                onChange={e => setGuestTeamId(e.target.value)}
                className="min-h-[40px] rounded-lg border border-input bg-background px-2 text-xs font-semibold"
              >
                {detail.match.teams.map(tm => (
                  <option key={tm.teamId} value={tm.teamId}>
                    {tm.shortName}
                  </option>
                ))}
              </select>
              <Button
                type="submit"
                size="sm"
                disabled={busy || !guestName.trim()}
                className="min-h-[40px] px-3 rounded-xl text-xs font-bold gap-1"
              >
                <UserPlus className="h-3.5 w-3.5" /> Add
              </Button>
            </form>
          )}

          <div className="max-h-56 overflow-y-auto divide-y divide-border/70 border border-border rounded-xl">
            {activeParticipants.length === 0 ? (
              <div className="p-4 text-xs text-muted-foreground text-center">
                No named participants in this match.
              </div>
            ) : (
              activeParticipants.map(p => {
                const tmShort =
                  detail.match.teams.find(t => t.teamId === p.teamId)?.shortName || p.teamId;
                return (
                  <div
                    key={p.participantId}
                    className="p-2.5 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <span className="font-bold truncate">{p.displayName}</span>
                      <span className="ml-2 px-1.5 py-0.5 rounded bg-muted text-[10px] font-bold">
                        {tmShort}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {canScore && (
                        <>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={busy}
                            onClick={() => handleGenerateClaimCode(p.participantId, p.displayName)}
                            className="min-h-[34px] px-2.5 rounded-lg text-[11px] font-extrabold gap-1"
                          >
                            <KeyRound className="h-3 w-3" /> Generate code
                          </Button>
                          <button
                            type="button"
                            aria-label={`Remove ${p.displayName}`}
                            disabled={busy}
                            onClick={async () => {
                              setBusy(true);
                              await getScoringApi()
                                .removeParticipant(matchId, p.participantId)
                                .then(() => onUpdated())
                                .catch(e => setErrorMsg(formatApiErrorForScorer(e).message))
                                .finally(() => setBusy(false));
                            }}
                            className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-lg border border-border text-muted-foreground hover:text-destructive"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* Single-Display Claim Code Card */}
        {issuedClaim && (
          <div
            data-testid="issued-claim-code-card"
            className="rounded-2xl border-2 border-primary bg-primary/10 p-4 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-xs font-extrabold">
                  One-time claim code for {issuedClaim.displayName}
                </div>
                <div className="text-[11px] text-muted-foreground">
                  Show this code once to the player — it cannot be retrieved after closing.
                </div>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => window.print()}
                className="min-h-[36px] text-xs font-bold gap-1 scoring-no-print"
              >
                <Printer className="h-3.5 w-3.5" /> Print slip
              </Button>
            </div>

            <div className="flex flex-wrap items-center gap-4">
              {issuedClaim.qrDataUrl && (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={issuedClaim.qrDataUrl}
                  alt="Player claim QR"
                  width={100}
                  height={100}
                  className="rounded-lg bg-white p-1 border border-border"
                />
              )}
              <div className="space-y-2">
                <div className="font-mono text-2xl sm:text-3xl font-black tracking-widest">
                  {issuedClaim.code}
                </div>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    navigator.clipboard?.writeText(issuedClaim.code);
                    setCopiedCode(true);
                  }}
                  className="min-h-[36px] px-3 text-xs font-bold gap-1 scoring-no-print"
                >
                  {copiedCode ? (
                    <Check className="h-3.5 w-3.5" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  <span>{copiedCode ? 'Copied code' : 'Copy code'}</span>
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>

      <ConfirmDangerSheet
        open={rotateConfirmOpen}
        onCancel={() => setRotateConfirmOpen(false)}
        title="Rotate shareable link?"
        description="Previous QR codes and shared spectator links will stop working immediately."
        confirmLabel="Rotate link"
        onConfirm={handleRotateLink}
      />
    </ScoringBottomSheet>
  );
}
