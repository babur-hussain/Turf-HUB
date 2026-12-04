import { z } from 'zod';
import { ValidationResult } from './errors';
import {
  CoreMatchState,
  EventEnvelope,
  MatchResult,
  MatchSetup,
  PackMilestone,
  PackProjections,
  ScoringDepth,
  StatDefinition,
} from './types';

export type SportCategory = 'TEAM_GOALS' | 'TEAM_POINTS' | 'RACKET_NET' | 'RAID' | 'CUSTOM';

export interface SportVariantDefinition<TConfig = Record<string, unknown>> {
  variantId: string;
  labelKey: string;
  defaultTeamSize: number;
  typicalDurationMinutes?: number;
  configDefaults: Partial<TConfig>;
}

export interface PackReduceOutput<TSportState> {
  sportState: TSportState;
  matchCompleted?: boolean;
  milestones?: Array<Omit<PackMilestone, 'seq'>>;
}

export interface SportPack<
  TConfig extends Record<string, unknown> = Record<string, unknown>,
  TSportState = Record<string, unknown>,
> {
  readonly sportId: string;
  readonly packVersion: string;
  readonly family: string;
  readonly category?: SportCategory;
  readonly iconKey?: string;
  readonly typicalDurationMinutes?: number;
  readonly labelKey: string;
  readonly variants: ReadonlyArray<SportVariantDefinition<TConfig>>;
  readonly supportedTeamSizes: {
    min: number;
    max: number;
    recommended: number[];
  };
  readonly defaultDepth?: ScoringDepth;
  readonly supportedDepths?: ReadonlyArray<ScoringDepth>;
  readonly statDefinitions?: ReadonlyArray<StatDefinition>;
  readonly configSchema: z.ZodType<TConfig, z.ZodTypeDef, any>;
  readonly configFieldsMeta?: Record<
    string,
    {
      labelKey: string;
      descriptionKey?: string;
      min?: number;
      max?: number;
      step?: number;
      enumLabels?: Record<string, string>;
    }
  >;
  readonly eventSchemas: Record<string, z.ZodTypeAny>;

  initState(setup: MatchSetup<TConfig>): TSportState;

  validate(coreState: CoreMatchState<TSportState>, event: EventEnvelope): ValidationResult;

  /**
   * Optional inspector returning the maximum scoring depth supported cleanly by an event's payload
   * (e.g. a GOAL without scorerId can run at QUICK, so returns 'QUICK', preventing unsafe mid-match
   * upgrades from QUICK -> STANDARD/DETAILED).
   */
  getEventAttributionDepth?(
    coreState: CoreMatchState<TSportState>,
    event: EventEnvelope,
  ): ScoringDepth;

  reduce(
    coreState: CoreMatchState<TSportState>,
    event: EventEnvelope,
    asOf?: string,
  ): PackReduceOutput<TSportState>;

  /** Optional hook when match explicitly transitions LIVE via MATCH_STARTED */
  onMatchStarted?(coreState: CoreMatchState<TSportState>, event: EventEnvelope): TSportState;

  /** Optional hook when match explicitly ends via MATCH_ENDED */
  onMatchEnded?(coreState: CoreMatchState<TSportState>, event: EventEnvelope): TSportState;

  calculateResult(coreState: CoreMatchState<TSportState>): MatchResult | undefined;

  project(coreState: CoreMatchState<TSportState>, asOf?: string): PackProjections;

  legalActions?(
    coreState: CoreMatchState<TSportState>,
  ): import('./legal-actions').LegalActionsResult;
}

/**
 * Generates a lightweight JSON Schema representation from a Zod object schema
 * for the setup wizard (`GET /v1/meta/sports`). Supports ZodDefault, ZodOptional,
 * ZodNumber, ZodBoolean, ZodString, and ZodEnum.
 */
export function zodToConfigJsonSchema(
  schema: z.ZodTypeAny,
  fieldsMeta?: SportPack['configFieldsMeta'],
): Record<string, unknown> {
  const unwrapped = unwrapZod(schema);
  if (!(unwrapped.base instanceof z.ZodObject)) {
    return { type: 'object', properties: {} };
  }

  const shape = unwrapped.base.shape as Record<string, z.ZodTypeAny>;
  const properties: Record<string, unknown> = {};
  const required: string[] = [];

  for (const [key, fieldSchema] of Object.entries(shape)) {
    const info = unwrapZod(fieldSchema);
    const meta = fieldsMeta?.[key] || {};
    const prop: Record<string, unknown> = { ...meta };

    if (info.hasDefault) {
      prop.default = info.defaultValue;
    } else if (!info.isOptional) {
      required.push(key);
    }

    if (info.base instanceof z.ZodNumber) {
      prop.type = 'number';
      for (const check of (info.base._def as { checks?: Array<{ kind: string; value?: number }> })
        .checks || []) {
        if (check.kind === 'int') prop.type = 'integer';
        if (check.kind === 'min' && check.value !== undefined) prop.minimum = check.value;
        if (check.kind === 'max' && check.value !== undefined) prop.maximum = check.value;
      }
    } else if (info.base instanceof z.ZodBoolean) {
      prop.type = 'boolean';
    } else if (info.base instanceof z.ZodString) {
      prop.type = 'string';
    } else if (info.base instanceof z.ZodEnum) {
      prop.type = 'string';
      prop.enum = info.base._def.values;
    } else if (info.base instanceof z.ZodNullable) {
      const inner = unwrapZod(info.base.unwrap());
      prop.type = inner.base instanceof z.ZodNumber ? 'number' : 'string';
      prop.nullable = true;
    } else {
      prop.type = 'unknown';
    }

    properties[key] = prop;
  }

  return {
    type: 'object',
    properties,
    required,
  };
}

function unwrapZod(schema: z.ZodTypeAny): {
  base: z.ZodTypeAny;
  isOptional: boolean;
  hasDefault: boolean;
  defaultValue: unknown;
} {
  let curr: z.ZodTypeAny = schema;
  let isOptional = false;
  let hasDefault = false;
  let defaultValue: unknown;

  for (let i = 0; i < 10; i++) {
    if (curr instanceof z.ZodDefault) {
      hasDefault = true;
      defaultValue = curr._def.defaultValue();
      curr = curr._def.innerType;
    } else if (curr instanceof z.ZodOptional) {
      isOptional = true;
      curr = curr._def.innerType;
    } else if (curr instanceof z.ZodEffects) {
      curr = curr._def.schema;
    } else {
      break;
    }
  }

  return { base: curr, isOptional, hasDefault, defaultValue };
}
