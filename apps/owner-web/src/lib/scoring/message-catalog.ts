'use client';

const SCORING_ENGLISH_MAP: Record<string, string> = {
  // Lifecycle & generic errors
  'scoring.actions.startMatch': 'Start match',
  'scoring.actions.changeDepth': 'Change scoring depth',
  'scoring.actions.cancelMatch': 'Cancel match',
  'scoring.actions.resumeMatch': 'Resume match',
  'scoring.actions.endMatch': 'End match',
  'scoring.actions.abandonMatch': 'Abandon match',
  'scoring.actions.pauseMatch': 'Pause match',
  'scoring.next.startMatch': 'Tap Start Match to begin live scoring',
  'scoring.next.resumeMatch': 'Match is paused — tap Resume to continue',
  'scoring.warnings.matchPaused': 'Match paused',
  'scoring.warnings.clockPaused': 'Clock paused',
  'scoring.errors.matchNotLive': 'Start the match before recording play.',
  'scoring.errors.matchPaused': 'Resume the match before recording play.',
  'scoring.errors.matchAlreadyEnded': 'This match has already ended.',
  'scoring.errors.cannotUndoDependency': 'Cannot undo because a later event depends on it.',

  // Cricket prompts, warnings & errors
  'scoring.cricket.next.startSuperOver': 'Scores level — start a Super Over',
  'scoring.cricket.next.startInnings': 'Start Innings {inningsNumber} to begin play',
  'scoring.cricket.next.selectNewBatter': 'A new batter must be selected before the next ball',
  'scoring.cricket.next.selectBowler': 'Select a bowler for the new over',
  'scoring.cricket.warnings.freeHit':
    'Free hit active — batter cannot be dismissed caught or bowled',
  'scoring.cricket.warnings.lastManStanding': 'Last man standing active',
  'scoring.cricket.selectBatterFirst': 'A new batter must be selected before the next ball.',
  'scoring.cricket.selectBowlerFirst': 'A bowler must be selected for this over before scoring.',
  'scoring.cricket.noActiveInnings': 'Start an innings before scoring balls.',
  'scoring.cricket.consecutiveOverSameBowler': 'The same bowler cannot bowl two consecutive overs.',
  'scoring.cricket.maxOversPerBowlerReached': 'This bowler has reached the max overs limit.',
  'scoring.cricket.invalidWicketOnFreeHit': 'Cannot be dismissed by that mode on a free hit.',
  'scoring.cricket.invalidWicketOnNoBall':
    'Only run-out, obstructing, or retired can happen on a no-ball.',

  // Cricket timeline
  'scoring.cricket.timeline.ball': '{overBall} · {runs} run(s)',
  'scoring.cricket.timeline.wicket': '{overBall} · WICKET ({wicketType})',
  'scoring.cricket.timeline.extra': '{overBall} · {extraType} (+{runs})',
  'scoring.timeline.cricket.ball': '{overBall}: {totalRuns} run(s) ({runsOffBat} off bat)',
  'scoring.timeline.cricket.boundary': '{overBall}: Boundary! {runsOffBat} runs',
  'scoring.timeline.cricket.inningsStarted': 'Innings {inningsNumber} started (Target {target})',
  'scoring.timeline.cricket.retiredHurt': '{batterId} retired hurt',
  'scoring.timeline.cricket.superOverStarted': 'Super Over Innings {inningsNumber} started',
  'scoring.timeline.cricket.wicket': '{overBall}: WICKET ({wicketType})!',

  // Football / Goal / Hockey / Basketball / Kabaddi / Racket / Custom
  'scoring.goal.next.startPeriod': 'Start next half or period',
  'scoring.goal.next.startExtraTime': 'Start extra time period',
  'scoring.goal.next.shootoutKick': 'Record next penalty shootout kick',
  'scoring.goal.next.startShootout': 'Scores level — start penalty shootout',
  'scoring.goal.warnings.secondYellowRisk': '{count} player(s) currently on a yellow card',
  'scoring.hockey.next.startPeriod': 'Start next quarter or half',
  'scoring.hockey.next.startShootout': 'Scores level — start shootout',
  'scoring.hockey.warnings.suspensionActive': '{count} player suspension(s) active',
  'scoring.basketball.next.startPeriod': 'Start next quarter',
  'scoring.basketball.next.startOvertime': 'Scores tied — start overtime period',
  'scoring.basketball.warnings.bonusFoul': 'Team in bonus ({fouls} fouls)',
  'scoring.basketball.warnings.foulOutRisk': '{count} player(s) one foul from fouling out',
  'scoring.kabaddi.next.startHalf': 'Start Half {halfNumber}',
  'scoring.kabaddi.next.startTiebreak': 'Start 5-raid tiebreak',
  'scoring.kabaddi.next.startGoldenRaid': 'Start Golden Raid',
  'scoring.kabaddi.warnings.doOrDie': 'Do-or-die raid ahead ({emptyRaids} empty raids)',
  'scoring.kabaddi.warnings.superTackle': 'Super tackle active ({defenders} defenders on mat)',
  // Kabaddi, Racket, Custom & Highlights
  'scoring.racket.next.sideChange': 'Switch ends before continuing',
  'scoring.racket.warnings.deuce': 'Deuce — win by 2 points',
  'scoring.racket.warnings.tiebreakActive': 'Tiebreak active',
  'scoring.custom.next.startPeriod': 'Start next period',
  'scoring.custom.warnings.suddenDeath': 'Sudden death overtime active',

  // Live broadcast highlights & common results
  'scoring.highlight.four': 'FOUR! Boundary hits the fence.',
  'scoring.highlight.six': 'SIX! Cleared the boundary rope.',
  'scoring.highlight.wicket': 'WICKET! Dismissal recorded.',
  'scoring.highlight.fifty': 'FIFTY! Milestone 50 runs.',
  'scoring.highlight.century': 'CENTURY! Milestone 100 runs.',
  'scoring.highlight.hatTrick': 'HAT-TRICK! Three consecutive wickets.',
  'scoring.highlight.inningsEnd': 'Innings complete.',
  'scoring.highlight.goal': 'GOAL! Back of the net.',
  'scoring.highlight.setWon': 'SET WON!',
  'scoring.highlight.matchPoint': 'MATCH POINT!',
  'scoring.highlight.threePointer': 'THREE-POINTER!',
  'scoring.highlight.allOut': 'ALL OUT!',
  'scoring.highlight.superRaid': 'SUPER RAID!',
  'scoring.highlight.superTackle': 'SUPER TACKLE!',
  'scoring.highlight.matchWon': 'FULL TIME! Result confirmed.',

  // Goal / Basketball / Kabaddi / Racket timeline keys
  'scoring.timeline.goal.goal': '{minute} · Goal for {teamId}',
  'scoring.timeline.goal.card': '{minute} · {cardType} card ({teamId})',
  'scoring.timeline.basketball.basket': 'Basket +{points} ({teamId})',
  'scoring.timeline.kabaddi.allOut': 'ALL OUT! {captorTeamId} claims bonus',
  'scoring.timeline.kabaddi.superRaid': 'SUPER RAID! {raidingTeamId}',
  'scoring.timeline.kabaddi.superTackle': 'SUPER TACKLE! {defendingTeamId}',
  'scoring.cricket.status.inProgress': '{runs}/{wickets} ({overs} ov)',
  'scoring.status.scheduled': 'Scheduled',
};

const SCORING_HINDI_MAP: Record<string, string> = {
  'scoring.highlight.four': 'चौका! शानदार बाउंड्री।',
  'scoring.highlight.six': 'छक्का! गेंद सीमा रेखा के पार।',
  'scoring.highlight.wicket': 'विकेट! बल्लेबाज़ आउट।',
  'scoring.highlight.fifty': 'अर्धशतक! 50 रन पूरे।',
  'scoring.highlight.century': 'शतक! 100 रन पूरे।',
  'scoring.highlight.hatTrick': 'हैट-ट्रिक! लगातार तीन विकेट।',
  'scoring.highlight.inningsEnd': 'पारी समाप्त।',
  'scoring.highlight.goal': 'गोल! टीम ने बढ़त बनाई।',
  'scoring.highlight.setWon': 'सेट जीता!',
  'scoring.highlight.matchPoint': 'मैच पॉइंट!',
  'scoring.highlight.threePointer': 'थ्री-पॉइंटर! तीन अंक।',
  'scoring.highlight.allOut': 'ऑल आउट!',
  'scoring.highlight.superRaid': 'सुपर रेड!',
  'scoring.highlight.superTackle': 'सुपर टैकल!',
  'scoring.highlight.matchWon': 'मैच समाप्त! परिणाम घोषित।',
  'scoring.timeline.cricket.ball': '{overBall}: {totalRuns} रन (बल्ले से {runsOffBat})',
  'scoring.timeline.cricket.boundary': '{overBall}: बाउंड्री! {runsOffBat} रन',
  'scoring.timeline.cricket.inningsStarted': 'पारी {inningsNumber} शुरू (लक्ष्य {target})',
  'scoring.timeline.cricket.retiredHurt': '{batterId} रिटायर्ड हर्ट',
  'scoring.timeline.cricket.superOverStarted': 'सुपर ओवर पारी {inningsNumber} शुरू',
  'scoring.timeline.cricket.wicket': '{overBall}: विकेट ({wicketType})!',
  'scoring.timeline.goal.goal': '{minute} · {teamId} का गोल',
  'scoring.timeline.goal.card': '{minute} · {cardType} कार्ड ({teamId})',
  'scoring.timeline.basketball.basket': '{teamId} को +{points} अंक',
  'scoring.timeline.kabaddi.allOut': 'ऑल आउट! {captorTeamId} को अतिरिक्त अंक',
  'scoring.timeline.kabaddi.superRaid': 'सुपर रेड! {raidingTeamId}',
  'scoring.timeline.kabaddi.superTackle': 'सुपर टैकल! {defendingTeamId}',
  'scoring.cricket.status.inProgress': '{runs}/{wickets} ({overs} ओवर)',
  'scoring.status.scheduled': 'निर्धारित',
};

export interface NameLookupMaps {
  teams?: Record<string, string>;
  participants?: Record<string, string>;
}

/**
 * Formats an engine `{ key, params }` payload or backend error into plain English or Hindi,
 * resolving participant/team IDs to display names whenever lookup maps are provided.
 */
export function formatEngineMessage(
  key?: string,
  params: Record<string, unknown> = {},
  lookups: NameLookupMaps = {},
  lang: 'en' | 'hi' = 'en',
): string {
  if (!key) return '';
  const template =
    (lang === 'hi' ? SCORING_HINDI_MAP[key] : undefined) ||
    SCORING_ENGLISH_MAP[key] ||
    key
      .split('.')
      .slice(-1)[0]!
      .replace(/([A-Z])/g, ' $1')
      .replace(/_/g, ' ')
      .replace(/^./, c => c.toUpperCase());

  let formatted = template;
  for (const [k, rawVal] of Object.entries(params)) {
    let resolved = rawVal;
    if (typeof rawVal === 'string') {
      if ((k.endsWith('TeamId') || k === 'teamId') && lookups.teams?.[rawVal]) {
        resolved = lookups.teams[rawVal];
      } else if (
        (k.endsWith('Id') || k === 'batterId' || k === 'bowlerId' || k === 'strikerId') &&
        lookups.participants?.[rawVal]
      ) {
        resolved = lookups.participants[rawVal];
      }
    }
    const display =
      resolved === undefined || resolved === null
        ? '—'
        : typeof resolved === 'object'
          ? JSON.stringify(resolved)
          : String(resolved);
    formatted = formatted.split(`{${k}}`).join(display);
  }
  return formatted.trim();
}

export function formatApiErrorForScorer(
  err: unknown,
  lookups: NameLookupMaps = {},
): {
  status?: number;
  code?: string;
  message: string;
  conflictingSeqs?: number[];
  missedEvents?: unknown[];
} {
  if (!err || typeof err !== 'object') {
    return { message: 'Could not reach the server. Please check your connection.' };
  }
  const anyErr = err as {
    statusCode?: number;
    status?: number;
    code?: string;
    message?: string;
    messageKey?: string;
    details?: {
      code?: string;
      messageKey?: string;
      params?: Record<string, unknown>;
      conflictingSeqs?: number[];
      missedEvents?: unknown[];
      holderUserId?: string;
    };
  };
  const status = anyErr.statusCode ?? anyErr.status;
  const code = anyErr.code || anyErr.details?.code;
  const messageKey = anyErr.messageKey || anyErr.details?.messageKey;

  if (status === 403 && code === 'SCORER_LEASE_REQUIRED') {
    return {
      status,
      code,
      message: 'Another scorer now holds control. Pad switched to read-only.',
    };
  }
  if (status === 403) {
    return {
      status,
      code,
      message: 'You do not have permission for this scoring action.',
    };
  }
  if (status === 409 && code === 'STALE_SEQ') {
    return {
      status,
      code,
      missedEvents: anyErr.details?.missedEvents,
      message: 'Another device updated the score first. Scoreboard refreshed.',
    };
  }

  const mappedFromKey = messageKey
    ? formatEngineMessage(messageKey, anyErr.details?.params, lookups)
    : '';
  const fallbackMsg =
    mappedFromKey && mappedFromKey !== messageKey
      ? mappedFromKey
      : anyErr.message && !anyErr.message.startsWith('scoring.')
        ? anyErr.message
        : formatEngineMessage(
            anyErr.message || code || 'Rule check failed',
            anyErr.details?.params,
            lookups,
          );

  return {
    status,
    code,
    message: fallbackMsg || 'Action rejected by sport rules.',
    conflictingSeqs: anyErr.details?.conflictingSeqs,
    missedEvents: anyErr.details?.missedEvents,
  };
}
