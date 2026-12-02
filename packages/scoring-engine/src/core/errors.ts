export const ScoringErrorCode = {
  RULE_VIOLATION: 'RULE_VIOLATION',
  MATCH_NOT_LIVE: 'MATCH_NOT_LIVE',
  MATCH_ALREADY_ENDED: 'MATCH_ALREADY_ENDED',
  STALE_SEQ: 'STALE_SEQ',
  UNKNOWN_EVENT: 'UNKNOWN_EVENT',
  INVALID_PAYLOAD: 'INVALID_PAYLOAD',
  INVALID_TRANSITION: 'INVALID_TRANSITION',
  UNDO_CONFLICT: 'UNDO_CONFLICT',
  CORRECTION_CONFLICT: 'CORRECTION_CONFLICT',
  PARTICIPANT_NOT_FOUND: 'PARTICIPANT_NOT_FOUND',
  DUPLICATE_PARTICIPANT: 'DUPLICATE_PARTICIPANT',
  TEAM_NOT_FOUND: 'TEAM_NOT_FOUND',
  UNKNOWN_SPORT_PACK: 'UNKNOWN_SPORT_PACK',
  INVALID_CONFIG: 'INVALID_CONFIG',
  CANNOT_UPGRADE_DEPTH: 'CANNOT_UPGRADE_DEPTH',
} as const;

export type ScoringErrorCode = (typeof ScoringErrorCode)[keyof typeof ScoringErrorCode];

export interface ValidationFailure {
  valid: false;
  code: ScoringErrorCode;
  messageKey: string;
  params?: Record<string, unknown>;
  details?: unknown;
}

export interface ValidationSuccess {
  valid: true;
}

export type ValidationResult = ValidationSuccess | ValidationFailure;

export class EngineError extends Error {
  public readonly code: ScoringErrorCode;
  public readonly messageKey: string;
  public readonly params?: Record<string, unknown>;
  public readonly details?: unknown;

  constructor(
    code: ScoringErrorCode,
    messageKey: string,
    params?: Record<string, unknown>,
    details?: unknown,
  ) {
    super(`${code}: ${messageKey}`);
    this.name = 'EngineError';
    this.code = code;
    this.messageKey = messageKey;
    this.params = params;
    this.details = details;
  }
}

export function fail(
  code: ScoringErrorCode,
  messageKey: string,
  params?: Record<string, unknown>,
  details?: unknown,
): ValidationFailure {
  return { valid: false, code, messageKey, params, details };
}

export const ok: ValidationSuccess = { valid: true };
