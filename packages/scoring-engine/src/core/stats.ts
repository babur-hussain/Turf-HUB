import { SportPack } from './pack';
import { MatchSetup, SCORING_DEPTH_RANK, ScoringDepth, StatDefinition } from './types';

export function resolveEffectiveDepth(
  setup: MatchSetup<any>,
  pack?: Pick<SportPack<any, any>, 'defaultDepth' | 'sportId'>,
): ScoringDepth {
  if (setup.ruleset?.depth) {
    return setup.ruleset.depth;
  }
  if (pack?.defaultDepth) {
    return pack.defaultDepth;
  }
  const sport = (pack?.sportId || setup.sport || '').toUpperCase();
  if (sport === 'CRICKET') {
    return 'DETAILED';
  }
  return 'STANDARD';
}

export function lowerDepth(a: ScoringDepth, b: ScoringDepth): ScoringDepth {
  return SCORING_DEPTH_RANK[a] <= SCORING_DEPTH_RANK[b] ? a : b;
}

export function isDepthAtLeast(current: ScoringDepth, minimum: ScoringDepth): boolean {
  return SCORING_DEPTH_RANK[current] >= SCORING_DEPTH_RANK[minimum];
}

function toNumericStat(val: unknown): number | undefined {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (typeof val === 'boolean') return val ? 1 : 0;
  return undefined;
}

/**
 * Pure career / multi-match stat aggregator over StatDefinitions and per-match stats records.
 * - SUM, MAX, MIN are associative across any grouping/order of matches.
 * - RATIO is always computed from summed numerators divided by summed denominators (never by averaging per-match ratios).
 */
export function aggregateStats(
  definitions: ReadonlyArray<StatDefinition>,
  perMatchStats: ReadonlyArray<Record<string, number | string | boolean | undefined>>,
): Record<string, number> {
  const result: Record<string, number> = {};

  // Precompute summed numerators & denominators across all matches
  const sums = new Map<string, number>();
  const counts = new Map<string, number>();
  const mins = new Map<string, number>();
  const maxes = new Map<string, number>();
  const distincts = new Map<string, Set<string>>();

  for (const row of perMatchStats) {
    if (!row) continue;
    for (const [k, raw] of Object.entries(row)) {
      if (raw !== undefined && raw !== null && raw !== '') {
        let set = distincts.get(k);
        if (!set) {
          set = new Set<string>();
          distincts.set(k, set);
        }
        set.add(String(raw));
      }
      const n = toNumericStat(raw);
      if (n !== undefined) {
        sums.set(k, (sums.get(k) || 0) + n);
        counts.set(k, (counts.get(k) || 0) + 1);
        const curMin = mins.get(k);
        if (curMin === undefined || n < curMin) mins.set(k, n);
        const curMax = maxes.get(k);
        if (curMax === undefined || n > curMax) maxes.set(k, n);
      }
    }
  }

  for (const def of definitions) {
    switch (def.aggregation) {
      case 'SUM':
        result[def.key] = sums.get(def.key) || 0;
        break;
      case 'MAX':
        result[def.key] = maxes.get(def.key) ?? 0;
        break;
      case 'MIN':
        result[def.key] = mins.get(def.key) ?? 0;
        break;
      case 'AVG': {
        const s = sums.get(def.key) || 0;
        const c = counts.get(def.key) || 0;
        result[def.key] = c > 0 ? Number((s / c).toFixed(2)) : 0;
        break;
      }
      case 'COUNT_DISTINCT':
        result[def.key] = distincts.get(def.key)?.size || 0;
        break;
      case 'RATIO': {
        const num = def.numeratorKey ? sums.get(def.numeratorKey) || 0 : 0;
        const rawDen = def.denominatorKey ? sums.get(def.denominatorKey) || 0 : 0;
        if (rawDen <= 0) {
          result[def.key] = 0;
          break;
        }
        const effectiveDen = def.denominatorBallsPerUnit
          ? rawDen / def.denominatorBallsPerUnit
          : rawDen;
        const mult = def.multiplier ?? 1;
        result[def.key] = Number(((num * mult) / effectiveDen).toFixed(2));
        break;
      }
    }
  }

  return result;
}
