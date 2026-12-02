import { SportCategory } from './pack';
import { PackRegistry, SportMetadataItem } from './registry';
import { ScoringDepth } from './types';

export interface VenueSportMapping {
  venueSport: string;
  packId: string;
  variant?: string;
  recommendedDepth?: ScoringDepth;
  warning?: string;
}

export interface SportCatalogueEntry {
  key: string;
  name: string;
  scorable: boolean;
  enabled: boolean;
  sportId: string;
  packId: string;
  defaultVariant?: string;
  packVersion?: string;
  family?: string;
  category: SportCategory;
  iconKey: string;
  defaultTeamSize: number;
  allowedTeamSizes: {
    min: number;
    max: number;
    recommended: number[];
  };
  typicalDurationMinutes: number;
  variants: SportMetadataItem['variants'];
  supportedDepths: ReadonlyArray<ScoringDepth>;
  defaultDepth: ScoringDepth;
  labels: {
    en: string;
    hi: string;
  };
  labelKey: string;
  configSchema: Record<string, unknown>;
  defaultConfig: Record<string, unknown>;
  statDefinitions: SportMetadataItem['statDefinitions'];
  warning?: string;
}

/**
 * Canonical 1:1 mapping from venue/ground `SportType` values to default scoring packs & variants.
 * Owners choose from these 11 `SportType` values when configuring venues, grounds, and search filters.
 */
export const VENUE_SPORT_TO_PACK: Record<string, Omit<VenueSportMapping, 'venueSport'>> = {
  CRICKET: { packId: 'CRICKET', variant: 'box_cricket', recommendedDepth: 'DETAILED' },
  FOOTBALL: { packId: 'FOOTBALL', variant: '5-a-side', recommendedDepth: 'STANDARD' },
  BADMINTON: { packId: 'BADMINTON', variant: 'singles', recommendedDepth: 'STANDARD' },
  TENNIS: { packId: 'TENNIS', variant: 'singles_bo3', recommendedDepth: 'STANDARD' },
  PADEL: { packId: 'PADEL', variant: 'golden_point', recommendedDepth: 'STANDARD' },
  TABLE_TENNIS: { packId: 'TABLE_TENNIS', variant: 'singles_bo5', recommendedDepth: 'STANDARD' },
  PICKLEBALL: { packId: 'PICKLEBALL', variant: 'doubles_sideout_11', recommendedDepth: 'STANDARD' },
  BASKETBALL: { packId: 'BASKETBALL', variant: 'fiba_5v5', recommendedDepth: 'STANDARD' },
  VOLLEYBALL: { packId: 'VOLLEYBALL', variant: 'indoor_bo5', recommendedDepth: 'STANDARD' },
  KABADDI: { packId: 'KABADDI', variant: 'pro', recommendedDepth: 'STANDARD' },
  HOCKEY: { packId: 'HOCKEY', variant: 'field', recommendedDepth: 'STANDARD' },
};

/**
 * Legacy / sub-format / custom preset aliases resolved cleanly when creating matches.
 * Note: Kho-Kho (`variant: 'kho_kho'`) and 3x3 Basketball (`variant: 'fiba_3x3'`) are
 * variants under `CUSTOM_POINTS` and `BASKETBALL` respectively, not separate `SportType` enum values.
 */
export const SPORT_ALIAS_TO_PACK: Record<string, Omit<VenueSportMapping, 'venueSport'>> = {
  BOX_CRICKET: { packId: 'CRICKET', variant: 'box_cricket', recommendedDepth: 'DETAILED' },
  CRICKET_T10: { packId: 'CRICKET', variant: 't10', recommendedDepth: 'DETAILED' },
  CRICKET_T20: { packId: 'CRICKET', variant: 't20', recommendedDepth: 'DETAILED' },
  FOOTBALL_5S: { packId: 'FOOTBALL', variant: '5-a-side', recommendedDepth: 'STANDARD' },
  FOOTBALL_7S: { packId: 'FOOTBALL', variant: '7-a-side', recommendedDepth: 'STANDARD' },
  FOOTBALL_11S: { packId: 'FOOTBALL', variant: '11-a-side', recommendedDepth: 'STANDARD' },
  FUTSAL: { packId: 'FOOTBALL', variant: 'futsal', recommendedDepth: 'STANDARD' },
  BASKETBALL_5V5: { packId: 'BASKETBALL', variant: 'fiba_5v5', recommendedDepth: 'STANDARD' },
  BASKETBALL_3X3: { packId: 'BASKETBALL', variant: 'fiba_3x3', recommendedDepth: 'STANDARD' },
  STREET_BASKETBALL: { packId: 'BASKETBALL', variant: 'street', recommendedDepth: 'QUICK' },
  BEACH_VOLLEYBALL: { packId: 'VOLLEYBALL', variant: 'beach', recommendedDepth: 'STANDARD' },
  PRO_KABADDI: { packId: 'KABADDI', variant: 'pro', recommendedDepth: 'STANDARD' },
  AMATEUR_KABADDI: { packId: 'KABADDI', variant: 'amateur', recommendedDepth: 'STANDARD' },
  FIELD_HOCKEY: { packId: 'HOCKEY', variant: 'field', recommendedDepth: 'STANDARD' },
  INDOOR_HOCKEY: { packId: 'HOCKEY', variant: 'indoor_5s', recommendedDepth: 'STANDARD' },
  HOCKEY_5S: { packId: 'HOCKEY', variant: 'indoor_5s', recommendedDepth: 'STANDARD' },
  KHO_KHO: { packId: 'CUSTOM_POINTS', variant: 'kho_kho', recommendedDepth: 'QUICK' },
  THROWBALL: { packId: 'CUSTOM_POINTS', variant: 'throwball', recommendedDepth: 'QUICK' },
  DODGEBALL: { packId: 'CUSTOM_POINTS', variant: 'dodgeball', recommendedDepth: 'QUICK' },
  TUG_OF_WAR: { packId: 'CUSTOM_POINTS', variant: 'tug_of_war', recommendedDepth: 'QUICK' },
  CUSTOM_POINTS: { packId: 'CUSTOM_POINTS', variant: 'blank', recommendedDepth: 'QUICK' },
};

const SPORT_LABELS: Record<string, { en: string; hi: string; iconKey: string }> = {
  CRICKET: { en: 'Cricket', hi: 'क्रिकेट', iconKey: 'cricket' },
  FOOTBALL: { en: 'Football', hi: 'फ़ुटबॉल', iconKey: 'football' },
  BADMINTON: { en: 'Badminton', hi: 'बैडमिंटन', iconKey: 'badminton' },
  TENNIS: { en: 'Tennis', hi: 'टेनिस', iconKey: 'tennis' },
  PADEL: { en: 'Padel', hi: 'पैडल', iconKey: 'padel' },
  TABLE_TENNIS: { en: 'Table Tennis', hi: 'टेबल टेनिस', iconKey: 'table_tennis' },
  PICKLEBALL: { en: 'Pickleball', hi: 'पिकलबॉल', iconKey: 'pickleball' },
  BASKETBALL: { en: 'Basketball', hi: 'बास्केटबॉल', iconKey: 'basketball' },
  VOLLEYBALL: { en: 'Volleyball', hi: 'वॉलीबॉल', iconKey: 'volleyball' },
  KABADDI: { en: 'Kabaddi', hi: 'कबड्डी', iconKey: 'kabaddi' },
  HOCKEY: { en: 'Hockey', hi: 'हॉकी', iconKey: 'hockey' },
  CUSTOM_POINTS: { en: 'Custom Sport', hi: 'कस्टम खेल', iconKey: 'custom_points' },
};

/**
 * Resolves any venue/ground sport identifier to a registered pack & default variant.
 * Unknown/unmapped sports fall back to `CUSTOM_POINTS` (when registered) with a warning string.
 */
export function venueSportToPack(venueSport: string, registry?: PackRegistry): VenueSportMapping {
  const key = venueSport.trim().toUpperCase();
  const mapped = VENUE_SPORT_TO_PACK[key] || SPORT_ALIAS_TO_PACK[key];
  if (mapped) {
    if (!registry || registry.has(mapped.packId)) {
      return { venueSport: key, ...mapped };
    }
    return {
      venueSport: key,
      packId: registry.has('CUSTOM_POINTS') ? 'CUSTOM_POINTS' : mapped.packId,
      variant: 'blank',
      recommendedDepth: 'QUICK',
      warning: `Pack "${mapped.packId}" is not registered yet; falling back to CUSTOM_POINTS.`,
    };
  }

  return {
    venueSport: key,
    packId: 'CUSTOM_POINTS',
    variant: 'blank',
    recommendedDepth: 'QUICK',
    warning: `Sport "${key}" has no dedicated rule pack and falls back to CUSTOM_POINTS.`,
  };
}

function formatDisplayName(key: string): string {
  return key
    .split('_')
    .map(w => w.charAt(0) + w.slice(1).toLowerCase())
    .join(' ');
}

/**
 * Builds the extended `/meta/sports` catalogue combining venue sport keys and registered packs.
 */
export function buildSportCatalogue(
  registry: PackRegistry,
  sportKeys: ReadonlyArray<string>,
  options: { disabledPacks?: ReadonlySet<string> } = {},
): SportCatalogueEntry[] {
  const packsBySport = new Map(registry.list().map(item => [item.sportId, item]));
  const uniqueKeys = Array.from(new Set(sportKeys.map(k => k.toUpperCase())));

  return uniqueKeys.map(sportKey => {
    const resolved = venueSportToPack(sportKey, registry);
    const packMeta = packsBySport.get(resolved.packId) || packsBySport.get(sportKey);
    const labels = SPORT_LABELS[sportKey] ||
      SPORT_LABELS[resolved.packId] || {
        en: formatDisplayName(sportKey),
        hi: formatDisplayName(sportKey),
        iconKey: sportKey.toLowerCase(),
      };

    const enabled = packMeta ? !options.disabledPacks?.has(packMeta.sportId) : false;

    if (!packMeta) {
      return {
        key: sportKey,
        name: labels.en,
        scorable: false,
        enabled: false,
        sportId: sportKey,
        packId: resolved.packId,
        defaultVariant: resolved.variant,
        category: 'CUSTOM',
        iconKey: labels.iconKey,
        defaultTeamSize: 2,
        allowedTeamSizes: { min: 1, max: 15, recommended: [2, 5] },
        typicalDurationMinutes: 60,
        variants: [],
        supportedDepths: ['QUICK', 'STANDARD', 'DETAILED'],
        defaultDepth: resolved.recommendedDepth || 'QUICK',
        labels: { en: labels.en, hi: labels.hi },
        labelKey: `sports.${sportKey.toLowerCase()}.label`,
        configSchema: { type: 'object', properties: {} },
        defaultConfig: {},
        statDefinitions: [],
        ...(resolved.warning ? { warning: resolved.warning } : {}),
      };
    }

    const defaultVariantDef =
      packMeta.variants.find(v => v.variantId === resolved.variant) || packMeta.variants[0];

    return {
      key: sportKey,
      name: labels.en,
      scorable: true,
      enabled,
      sportId: packMeta.sportId,
      packId: packMeta.sportId,
      defaultVariant: defaultVariantDef?.variantId || resolved.variant,
      packVersion: packMeta.packVersion,
      family: packMeta.family,
      category: packMeta.category,
      iconKey: packMeta.iconKey || labels.iconKey,
      defaultTeamSize:
        defaultVariantDef?.defaultTeamSize || packMeta.supportedTeamSizes.recommended[0] || 2,
      allowedTeamSizes: packMeta.supportedTeamSizes,
      typicalDurationMinutes:
        defaultVariantDef?.typicalDurationMinutes || packMeta.typicalDurationMinutes || 60,
      variants: packMeta.variants,
      supportedDepths: packMeta.supportedDepths,
      defaultDepth: resolved.recommendedDepth || packMeta.defaultDepth,
      labels: { en: labels.en, hi: labels.hi },
      labelKey: packMeta.labelKey,
      configSchema: packMeta.configSchema,
      defaultConfig: packMeta.defaultConfig,
      statDefinitions: packMeta.statDefinitions,
      ...(resolved.warning ? { warning: resolved.warning } : {}),
    };
  });
}
