import type { SportPack } from './pack';
import { resolveEffectiveDepth } from './stats';
import { CoreMatchState, LifecycleEventType, MatchStatus, ScoringDepth } from './types';

export interface LegalActionPreset {
  id: string;
  labelKey: string;
  payloadPatch: Record<string, unknown>;
}

export interface LegalActionDescriptor {
  eventType: string;
  labelKey: string;
  requiredFields: string[];
  optionalFields: string[];
  presets?: LegalActionPreset[];
}

export interface BlockedActionDescriptor {
  eventType: string;
  code: string;
  messageKey: string;
  params?: Record<string, unknown>;
}

export interface PendingDecisionPrompt {
  code: string;
  messageKey: string;
  params?: Record<string, unknown>;
  blocking: boolean;
  suggestedEventType?: string;
}

export interface LegalWarningBadge {
  code: string;
  messageKey: string;
  params?: Record<string, unknown>;
  severity: 'info' | 'warning' | 'danger';
}

export interface LegalActionsResult {
  depth: ScoringDepth;
  status: MatchStatus;
  availableEvents: LegalActionDescriptor[];
  blockedEvents: BlockedActionDescriptor[];
  requiredNext: PendingDecisionPrompt[];
  warnings: LegalWarningBadge[];
}

/**
 * Resolves lifecycle-level legal actions uniformly (SCHEDULED / PAUSED / terminal states)
 * and delegates active LIVE state rules to the sport pack's pure `legalActions` method.
 */
export function computeLegalActions<
  TConfig extends Record<string, unknown> = Record<string, unknown>,
  TSportState = Record<string, unknown>,
>(
  pack: SportPack<TConfig, TSportState>,
  coreState: CoreMatchState<TSportState>,
): LegalActionsResult {
  const depth = resolveEffectiveDepth(coreState.setup, pack);
  const allSportTypes = Object.keys(pack.eventSchemas);

  if (coreState.status === 'SCHEDULED') {
    return {
      depth,
      status: coreState.status,
      availableEvents: [
        {
          eventType: LifecycleEventType.MATCH_STARTED,
          labelKey: 'scoring.actions.startMatch',
          requiredFields: [],
          optionalFields: [],
        },
        {
          eventType: LifecycleEventType.DEPTH_CHANGED,
          labelKey: 'scoring.actions.changeDepth',
          requiredFields: ['depth'],
          optionalFields: ['reason'],
        },
        {
          eventType: LifecycleEventType.MATCH_CANCELLED,
          labelKey: 'scoring.actions.cancelMatch',
          requiredFields: [],
          optionalFields: ['reason'],
        },
      ],
      blockedEvents: allSportTypes.map(eventType => ({
        eventType,
        code: 'MATCH_NOT_STARTED',
        messageKey: 'scoring.errors.matchNotLive',
      })),
      requiredNext: [
        {
          code: 'START_MATCH',
          messageKey: 'scoring.next.startMatch',
          blocking: true,
          suggestedEventType: LifecycleEventType.MATCH_STARTED,
        },
      ],
      warnings: [],
    };
  }

  if (coreState.status === 'PAUSED') {
    return {
      depth,
      status: coreState.status,
      availableEvents: [
        {
          eventType: LifecycleEventType.MATCH_RESUMED,
          labelKey: 'scoring.actions.resumeMatch',
          requiredFields: [],
          optionalFields: [],
        },
        {
          eventType: LifecycleEventType.MATCH_ENDED,
          labelKey: 'scoring.actions.endMatch',
          requiredFields: [],
          optionalFields: [],
        },
        {
          eventType: LifecycleEventType.MATCH_ABANDONED,
          labelKey: 'scoring.actions.abandonMatch',
          requiredFields: ['reason'],
          optionalFields: [],
        },
      ],
      blockedEvents: allSportTypes.map(eventType => ({
        eventType,
        code: 'MATCH_PAUSED',
        messageKey: 'scoring.errors.matchPaused',
      })),
      requiredNext: [
        {
          code: 'RESUME_MATCH',
          messageKey: 'scoring.next.resumeMatch',
          blocking: true,
          suggestedEventType: LifecycleEventType.MATCH_RESUMED,
        },
      ],
      warnings: [
        {
          code: 'MATCH_PAUSED',
          messageKey: 'scoring.warnings.matchPaused',
          severity: 'warning',
        },
      ],
    };
  }

  if (
    coreState.status === 'COMPLETED' ||
    coreState.status === 'ABANDONED' ||
    coreState.status === 'CANCELLED'
  ) {
    return {
      depth,
      status: coreState.status,
      availableEvents: [],
      blockedEvents: allSportTypes.map(eventType => ({
        eventType,
        code: 'MATCH_ALREADY_ENDED',
        messageKey: 'scoring.errors.matchAlreadyEnded',
      })),
      requiredNext: [],
      warnings: [],
    };
  }

  // LIVE status
  const packResult = pack.legalActions
    ? pack.legalActions(coreState)
    : {
        depth,
        status: coreState.status,
        availableEvents: allSportTypes.map(eventType => ({
          eventType,
          labelKey: `scoring.actions.${eventType.toLowerCase()}`,
          requiredFields: [],
          optionalFields: [],
        })),
        blockedEvents: [],
        requiredNext: [],
        warnings: [],
      };

  const lifecycleActions: LegalActionDescriptor[] = [
    {
      eventType: LifecycleEventType.MATCH_PAUSED,
      labelKey: 'scoring.actions.pauseMatch',
      requiredFields: [],
      optionalFields: [],
    },
    {
      eventType: LifecycleEventType.MATCH_ENDED,
      labelKey: 'scoring.actions.endMatch',
      requiredFields: [],
      optionalFields: [],
    },
    {
      eventType: LifecycleEventType.MATCH_ABANDONED,
      labelKey: 'scoring.actions.abandonMatch',
      requiredFields: ['reason'],
      optionalFields: [],
    },
  ];

  const existingTypes = new Set(packResult.availableEvents.map(a => a.eventType));
  return {
    ...packResult,
    depth,
    status: coreState.status,
    availableEvents: [
      ...packResult.availableEvents,
      ...lifecycleActions.filter(a => !existingTypes.has(a.eventType)),
    ],
  };
}
