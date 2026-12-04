import { PackProjections } from '@turfhub/scoring-engine';
import { MatchDocument } from '../schemas/match.schema';

export function maskMinorDisplayName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'Player';
  if (parts.length === 1) {
    return `${parts[0]!.charAt(0).toUpperCase()}.`;
  }
  const first = parts[0]!;
  const lastInitial = parts[parts.length - 1]!.charAt(0).toUpperCase();
  return `${first} ${lastInitial}.`;
}

export function shortenDisplayName(fullName: string): string {
  return maskMinorDisplayName(fullName);
}

export interface VenueCityInfo {
  venueName: string;
  city: string;
}

export interface PublicMatchDto {
  id: string;
  sport: string;
  variant?: string;
  depth?: string;
  title?: string;
  status: string;
  scheduledAt: Date;
  startedAt?: Date;
  endedAt?: Date;
  venue: VenueCityInfo;
  teams: Array<{ teamId: string; name: string; shortName: string; colour?: string }>;
  participants: Array<{
    participantId: string;
    displayName: string;
    teamId: string;
    role?: string;
    isMinor: boolean;
  }>;
  lastSeq: number;
  maxSeq: number;
  stateVersion: number;
  revision: number;
  scoreboard: Record<string, unknown>;
  scorecard: Record<string, unknown>;
  timeline: Array<Record<string, unknown>>;
  highlights: Array<Record<string, unknown>>;
  participantStats: Record<string, unknown>;
  result?: Record<string, unknown> | null;
}

export function buildParticipantDisplayMap(
  match: MatchDocument,
  useShortNames = false,
): Map<string, string> {
  const map = new Map<string, string>();
  for (const p of match.participants || []) {
    if (p.removed) continue;
    let display = p.displayName;
    if (p.anonymised) {
      display = p.displayName; // Already pseudonymous ("Player-xxxx")
    } else if (p.isMinor) {
      display = maskMinorDisplayName(p.displayName);
    } else if (useShortNames) {
      display = shortenDisplayName(p.displayName);
    }
    map.set(p.participantId, display);
  }
  return map;
}

/**
 * Produces strictly scrubbed public/shared DTO with ZERO PII or internal fields:
 * NEVER exposes phone, email, userId, bookingId, bookingCode, tenantId, claimCodes, or scorer info.
 */
export function toPublicMatchDto(
  match: MatchDocument,
  projections: PackProjections,
  venue: VenueCityInfo,
  options: { useShortNames?: boolean } = {},
): PublicMatchDto {
  const displayMap = buildParticipantDisplayMap(match, options.useShortNames);

  const sanitizedStats: Record<string, unknown> = {};
  for (const [pid, stat] of Object.entries(projections.participantStats || {})) {
    sanitizedStats[pid] = {
      participantId: stat.participantId,
      displayName: displayMap.get(pid) || stat.displayName,
      teamId: stat.teamId,
      sport: stat.sport,
      stats: stat.stats,
    };
  }

  return {
    id: match._id.toString(),
    sport: match.sport,
    variant: match.variant,
    depth: match.ruleset?.depth,
    title: match.title,
    status: match.status,
    scheduledAt: match.scheduledAt,
    startedAt: match.startedAt,
    endedAt: match.endedAt,
    venue: {
      venueName: venue.venueName,
      city: venue.city,
    },
    teams: (match.teams || []).map(t => ({
      teamId: t.teamId,
      name: t.name,
      shortName: t.shortName,
      ...(t.colour ? { colour: t.colour } : {}),
    })),
    participants: (match.participants || [])
      .filter(p => !p.removed)
      .map(p => ({
        participantId: p.participantId,
        displayName: displayMap.get(p.participantId) || 'Player',
        teamId: p.teamId,
        ...(p.role ? { role: p.role } : {}),
        isMinor: Boolean(p.isMinor),
      })),
    lastSeq: match.lastSeq,
    maxSeq: match.lastSeq,
    stateVersion: match.stateVersion,
    revision: match.revision,
    scoreboard: projections.scoreboard as unknown as Record<string, unknown>,
    scorecard: projections.scorecard as unknown as Record<string, unknown>,
    timeline: projections.timeline as unknown as Array<Record<string, unknown>>,
    highlights: (projections.highlights || []) as unknown as Array<Record<string, unknown>>,
    participantStats: sanitizedStats,
    result: projections.scoreboard?.result
      ? (projections.scoreboard.result as unknown as Record<string, unknown>)
      : match.result || null,
  };
}

export function toPublicLiveSummaryDto(match: MatchDocument, venue: VenueCityInfo) {
  return {
    id: match._id.toString(),
    venueId: match.venueId.toString(),
    sport: match.sport,
    variant: match.variant,
    title: match.title,
    status: match.status,
    scheduledAt: match.scheduledAt,
    startedAt: match.startedAt,
    venue: {
      venueName: venue.venueName,
      city: venue.city,
    },
    teams: (match.teams || []).map(t => ({
      teamId: t.teamId,
      name: t.name,
      shortName: t.shortName,
      ...(t.colour ? { colour: t.colour } : {}),
    })),
    lastSeq: match.lastSeq,
    scoreboard: match.state?.scoreboard || null,
    summary: match.state?.summary || null,
  };
}
