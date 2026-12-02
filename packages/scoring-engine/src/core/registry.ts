import { EngineError, ScoringErrorCode } from './errors';
import { SportCategory, SportPack, zodToConfigJsonSchema } from './pack';
import { ScoringDepth, StatDefinition } from './types';

export interface SportMetadataItem {
  sportId: string;
  labelKey: string;
  family: string;
  category: SportCategory;
  iconKey: string;
  typicalDurationMinutes: number;
  packVersion: string;
  variants: SportPack['variants'];
  supportedTeamSizes: SportPack['supportedTeamSizes'];
  defaultDepth: ScoringDepth;
  supportedDepths: ReadonlyArray<ScoringDepth>;
  statDefinitions: ReadonlyArray<StatDefinition>;
  configSchema: Record<string, unknown>;
  defaultConfig: Record<string, unknown>;
}

export class PackRegistry {
  private readonly packs = new Map<string, SportPack<any, any>>();

  private makeKey(sportId: string, packVersion?: string): string {
    return packVersion ? `${sportId}@${packVersion}` : sportId;
  }

  register<TConfig extends Record<string, unknown>, TSportState>(
    pack: SportPack<TConfig, TSportState>,
  ): void {
    const versionKey = this.makeKey(pack.sportId, pack.packVersion);
    this.packs.set(versionKey, pack);
    // Register/update latest pointer for sportId
    this.packs.set(pack.sportId, pack);
  }

  get(sportId: string, packVersion?: string): SportPack<any, any> {
    if (packVersion) {
      const exact = this.packs.get(this.makeKey(sportId, packVersion));
      if (exact) return exact;
    }
    const latest = this.packs.get(sportId);
    if (!latest) {
      throw new EngineError(
        ScoringErrorCode.UNKNOWN_SPORT_PACK,
        'scoring.errors.unknownSportPack',
        {
          sportId,
          packVersion,
        },
      );
    }
    return latest;
  }

  has(sportId: string, packVersion?: string): boolean {
    if (packVersion) {
      return this.packs.has(this.makeKey(sportId, packVersion)) || this.packs.has(sportId);
    }
    return this.packs.has(sportId);
  }

  list(): SportMetadataItem[] {
    const seen = new Set<string>();
    const items: SportMetadataItem[] = [];

    for (const [key, pack] of this.packs.entries()) {
      if (key.includes('@') || seen.has(pack.sportId)) continue;
      seen.add(pack.sportId);

      const defaultSeed = pack.variants[0]?.configDefaults || {};
      const defaultParsed = pack.configSchema.safeParse(defaultSeed);
      const inferredCategory: SportCategory =
        pack.category ||
        (pack.family === 'goal_sport'
          ? 'TEAM_GOALS'
          : pack.family === 'racket_net'
            ? 'RACKET_NET'
            : pack.family === 'raid'
              ? 'RAID'
              : pack.family === 'custom'
                ? 'CUSTOM'
                : 'TEAM_POINTS');

      items.push({
        sportId: pack.sportId,
        labelKey: pack.labelKey,
        family: pack.family,
        category: inferredCategory,
        iconKey: pack.iconKey || pack.sportId.toLowerCase(),
        typicalDurationMinutes:
          pack.typicalDurationMinutes || pack.variants[0]?.typicalDurationMinutes || 60,
        packVersion: pack.packVersion,
        variants: pack.variants,
        supportedTeamSizes: pack.supportedTeamSizes,
        defaultDepth: pack.defaultDepth || (pack.sportId === 'CRICKET' ? 'DETAILED' : 'STANDARD'),
        supportedDepths: pack.supportedDepths || ['QUICK', 'STANDARD', 'DETAILED'],
        statDefinitions: pack.statDefinitions || [],
        configSchema: zodToConfigJsonSchema(pack.configSchema, pack.configFieldsMeta),
        defaultConfig: defaultParsed.success ? defaultParsed.data : {},
      });
    }

    return items;
  }

  resolveAndFreezeConfig(
    sportId: string,
    variantId?: string,
    overrides?: Record<string, unknown>,
    depth?: ScoringDepth,
  ): { pack: SportPack<any, any>; config: Record<string, unknown>; depth: ScoringDepth } {
    const pack = this.get(sportId);
    const resolvedDepth: ScoringDepth =
      depth || pack.defaultDepth || (pack.sportId === 'CRICKET' ? 'DETAILED' : 'STANDARD');
    const supportedDepths = pack.supportedDepths || ['QUICK', 'STANDARD', 'DETAILED'];
    if (!supportedDepths.includes(resolvedDepth)) {
      throw new EngineError(ScoringErrorCode.INVALID_CONFIG, 'scoring.errors.unsupportedDepth', {
        sportId,
        depth: resolvedDepth,
      });
    }

    let variantDefaults: Record<string, unknown> = {};

    if (variantId) {
      const variant = pack.variants.find(v => v.variantId === variantId);
      if (!variant) {
        throw new EngineError(ScoringErrorCode.INVALID_CONFIG, 'scoring.errors.unknownVariant', {
          sportId,
          variantId,
        });
      }
      variantDefaults = { ...variant.configDefaults };
    } else if (pack.variants[0]?.configDefaults) {
      variantDefaults = { ...pack.variants[0].configDefaults };
    }

    const merged = { ...variantDefaults, ...(overrides || {}) };
    const parsed = pack.configSchema.safeParse(merged);
    if (!parsed.success) {
      throw new EngineError(
        ScoringErrorCode.INVALID_CONFIG,
        'scoring.errors.invalidConfig',
        { sportId },
        parsed.error.flatten(),
      );
    }

    return { pack, config: parsed.data, depth: resolvedDepth };
  }
}

export const defaultPackRegistry = new PackRegistry();
