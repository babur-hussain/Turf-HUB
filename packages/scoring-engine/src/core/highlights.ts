import {
  CoreMatchState,
  HighlightKind,
  MatchHighlight,
  PackMilestone,
  PackProjections,
  TimelineEntry,
} from './types';

function highlightFromMilestone(m: PackMilestone): MatchHighlight | null {
  if (m.kind === 'match.completed') {
    const res = m.data.result as { winnerTeamId?: string; status?: string } | undefined;
    return {
      seq: m.seq,
      kind: 'MATCH_WON',
      priority: 3,
      teamId: res?.winnerTeamId,
      message: {
        key: 'scoring.highlight.matchWon',
        params: { winnerTeamId: res?.winnerTeamId || '', status: res?.status || 'WIN' },
      },
      data: m.data,
    };
  }

  if (m.kind !== 'match.milestone') return null;
  const tag = String(m.data.milestone || '');

  switch (tag) {
    case 'wicket':
      return {
        seq: m.seq,
        kind: 'WICKET',
        priority: 2,
        participantId: typeof m.data.batterOutId === 'string' ? m.data.batterOutId : undefined,
        message: { key: 'scoring.highlight.wicket', params: m.data },
        data: m.data,
      };
    case 'fifty':
      return {
        seq: m.seq,
        kind: 'FIFTY',
        priority: 2,
        participantId: typeof m.data.batterId === 'string' ? m.data.batterId : undefined,
        message: { key: 'scoring.highlight.fifty', params: m.data },
        data: m.data,
      };
    case 'century':
      return {
        seq: m.seq,
        kind: 'CENTURY',
        priority: 3,
        participantId: typeof m.data.batterId === 'string' ? m.data.batterId : undefined,
        message: { key: 'scoring.highlight.century', params: m.data },
        data: m.data,
      };
    case 'hat_trick':
      return {
        seq: m.seq,
        kind: 'HAT_TRICK',
        priority: 3,
        participantId: typeof m.data.bowlerId === 'string' ? m.data.bowlerId : undefined,
        message: { key: 'scoring.highlight.hatTrick', params: m.data },
        data: m.data,
      };
    case 'innings_end':
      return {
        seq: m.seq,
        kind: 'INNINGS_END',
        priority: 2,
        teamId: typeof m.data.battingTeamId === 'string' ? m.data.battingTeamId : undefined,
        message: { key: 'scoring.highlight.inningsEnd', params: m.data },
        data: m.data,
      };
    case 'goal':
      return {
        seq: m.seq,
        kind: 'GOAL',
        priority: 2,
        teamId: typeof m.data.teamId === 'string' ? m.data.teamId : undefined,
        participantId: typeof m.data.scorerId === 'string' ? m.data.scorerId : undefined,
        message: { key: 'scoring.highlight.goal', params: m.data },
        data: m.data,
      };
    case 'set_won':
      return {
        seq: m.seq,
        kind: 'SET_WON',
        priority: 3,
        teamId: typeof m.data.winnerTeamId === 'string' ? m.data.winnerTeamId : undefined,
        message: { key: 'scoring.highlight.setWon', params: m.data },
        data: m.data,
      };
    case 'all_out':
      return {
        seq: m.seq,
        kind: 'ALL_OUT',
        priority: 3,
        teamId: typeof m.data.captorTeamId === 'string' ? m.data.captorTeamId : undefined,
        message: { key: 'scoring.highlight.allOut', params: m.data },
        data: m.data,
      };
    case 'super_raid':
      return {
        seq: m.seq,
        kind: 'SUPER_RAID',
        priority: 2,
        teamId: typeof m.data.raidingTeamId === 'string' ? m.data.raidingTeamId : undefined,
        participantId: typeof m.data.raiderId === 'string' ? m.data.raiderId : undefined,
        message: { key: 'scoring.highlight.superRaid', params: m.data },
        data: m.data,
      };
    case 'super_tackle':
      return {
        seq: m.seq,
        kind: 'SUPER_TACKLE',
        priority: 2,
        teamId: typeof m.data.defendingTeamId === 'string' ? m.data.defendingTeamId : undefined,
        participantId: typeof m.data.tacklerId === 'string' ? m.data.tacklerId : undefined,
        message: { key: 'scoring.highlight.superTackle', params: m.data },
        data: m.data,
      };
    default:
      return null;
  }
}

function highlightFromTimelineEntry(entry: TimelineEntry, sport: string): MatchHighlight | null {
  if (sport === 'CRICKET' && entry.type === 'BOUNDARY') {
    const runsOffBat = Number(entry.data.runsOffBat ?? 0);
    const kind: HighlightKind = runsOffBat === 6 ? 'BOUNDARY_SIX' : 'BOUNDARY_FOUR';
    return {
      seq: entry.seq,
      kind,
      priority: runsOffBat === 6 ? 2 : 1,
      participantId: typeof entry.data.strikerId === 'string' ? entry.data.strikerId : undefined,
      message: {
        key: runsOffBat === 6 ? 'scoring.highlight.six' : 'scoring.highlight.four',
        params: entry.data,
      },
      data: entry.data,
    };
  }

  if (sport === 'BASKETBALL' && (entry.type === 'POINTS' || entry.type === 'BASKET')) {
    const pts = Number(entry.data.points ?? 0);
    if (pts === 3) {
      return {
        seq: entry.seq,
        kind: 'THREE_POINTER',
        priority: 1,
        teamId: typeof entry.data.teamId === 'string' ? entry.data.teamId : undefined,
        participantId: typeof entry.data.playerId === 'string' ? entry.data.playerId : undefined,
        message: { key: 'scoring.highlight.threePointer', params: entry.data },
        data: entry.data,
      };
    }
  }

  return null;
}

/**
 * Derives structured, locale-neutral highlights ordered chronologically with priority
 * so banners, broadcast overlays, and throttled push notifications share one truth.
 */
export function deriveMatchHighlights(
  coreState: CoreMatchState<unknown>,
  projections: Pick<PackProjections, 'timeline' | 'scoreboard'>,
): MatchHighlight[] {
  const out: MatchHighlight[] = [];
  const sport = coreState.setup.sport;

  for (const m of coreState.milestones) {
    const h = highlightFromMilestone(m);
    if (h) out.push(h);
  }

  for (const entry of projections.timeline) {
    const h = highlightFromTimelineEntry(entry, sport);
    if (h) out.push(h);
  }

  // Surface active Match Point if racket-net liveDetails flag it
  const live = projections.scoreboard.liveDetails;
  if (live && live.isMatchPoint === true && projections.scoreboard.status === 'LIVE') {
    out.push({
      seq: coreState.lastSeq,
      kind: 'MATCH_POINT',
      priority: 2,
      message: {
        key: 'scoring.highlight.matchPoint',
        params: { seq: coreState.lastSeq },
      },
      data: { matchPointTeamId: live.matchPointTeamId },
    });
  }

  return out.sort((a, b) => a.seq - b.seq || a.priority - b.priority);
}
