'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  ArrowDown,
  ArrowLeft,
  ArrowLeftRight,
  ArrowRight,
  ArrowUp,
  CalendarClock,
  Check,
  Eye,
  Play,
  Plus,
  RotateCcw,
  ShieldCheck,
  ShieldOff,
  Sparkles,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import { defaultPackRegistry } from '@turfhub/scoring-engine';
import type { MatchVisibility, ScoringDepth } from '@turfhub/api-client';
import { SportIcon } from '@/components/common/SportIcon';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { useTheme } from 'next-themes';
import {
  SchemaConfigForm,
  summarizeMatchRules,
  type JsonConfigSchema,
} from '@/components/scoring/SchemaConfigForm';
import { getTeamContrastToken } from '@/components/scoring/team-contrast';
import { getScoringApi, isHttpStatusError, useScoringPermissions } from '@/lib/scoring/api';
import {
  type CatalogueSportItem,
  type CatalogueVariant,
  normalizeCatalogueSportItem,
  useMatchSuggestions,
  useOwnerVenues,
  useRecentParticipants,
  useSportsCatalogue,
  useVenueGrounds,
} from '@/lib/scoring/hooks';
import { toast } from 'sonner';

const DRAFT_STORAGE_KEY = 'turfhub_match_wizard_draft_v2';

interface DraftParticipant {
  participantId: string;
  displayName: string;
  teamId: string;
  role?: string;
  isGuest: boolean;
  isMinor: boolean;
}

interface WizardDraft {
  step: number;
  bookingId?: string;
  venueId: string;
  groundId: string;
  sport: string;
  packId: string;
  variant: string;
  depth: ScoringDepth;
  config: Record<string, unknown>;
  title: string;
  scheduledAtLocal: string;
  teams: [
    { teamId: string; name: string; shortName: string; colour: string },
    { teamId: string; name: string; shortName: string; colour: string },
  ];
  participants: DraftParticipant[];
  visibility: MatchVisibility;
}

const SWATCH_COLOURS = [
  '#15803D',
  '#1D4ED8',
  '#D97706',
  '#DC2626',
  '#7C3AED',
  '#0F766E',
  '#BE123C',
  '#1E293B',
];

const STEPS = [
  { num: 1, title: '1. Sport' },
  { num: 2, title: '2. Depth & rules' },
  { num: 3, title: '3. Teams' },
  { num: 4, title: '4. Squad' },
  { num: 5, title: '5. Visibility' },
  { num: 6, title: '6. Review' },
] as const;

const DEPTH_CARDS: Array<{ id: ScoringDepth; title: string; summary: string; detail: string }> = [
  {
    id: 'QUICK',
    title: 'Quick (Default)',
    summary: 'Team totals, overs, wickets, goals and points only. Zero player pickers.',
    detail: 'Fastest option for casual hourly turf bookings.',
  },
  {
    id: 'STANDARD',
    title: 'Standard',
    summary: 'Tracks batters, bowlers, goal scorers, cards and raiders. Great for leagues.',
    detail: 'Builds individual match statistics and player leaderboards.',
  },
  {
    id: 'DETAILED',
    title: 'Detailed',
    summary: 'Captures catches, assists, field events and full play-by-play attribution.',
    detail: 'Best for tournaments requiring complete box scores.',
  },
];

const VISIBILITY_OPTIONS: Array<{
  id: MatchVisibility;
  title: string;
  desc: string;
}> = [
  {
    id: 'LINK',
    title: 'Share link only (Default)',
    desc: 'Anyone with the secret unguessable link or QR code can watch live. Not listed publicly.',
  },
  {
    id: 'PARTICIPANTS',
    title: 'Claimed players & staff only',
    desc: 'Visible only to signed-in participants who claimed their slot and this turf team.',
  },
  {
    id: 'PRIVATE',
    title: 'Private (Owners & staff only)',
    desc: 'Hidden from spectators. Only venue staff can open and verify the scorecard.',
  },
  {
    id: 'PUBLIC',
    title: 'Public turf discovery',
    desc: 'Appears on the venue page and public live board (automatically excluded if minor players are flagged).',
  },
];

function getRoleOptionsForPack(packId: string): string[] {
  const upper = packId.toUpperCase();
  if (upper === 'CRICKET') return ['BATTER', 'BOWLER', 'ALLROUNDER', 'WICKETKEEPER', 'SUB'];
  if (upper === 'VOLLEYBALL') return ['STARTER', 'LIBERO', 'SUB'];
  if (upper === 'KABADDI') return ['RAIDER', 'DEFENDER', 'ALLROUNDER', 'SUB'];
  if (upper === 'BASKETBALL') return ['GUARD', 'FORWARD', 'CENTER', 'SUB'];
  return ['STARTER', 'CAPTAIN', 'KEEPER', 'SUB'];
}

function formatLocalDatetimeInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
}

function defaultLocalDatetime(): string {
  return formatLocalDatetimeInput(new Date(Date.now() + 10 * 60_000));
}

function isoToLocalDatetimeInput(iso?: string | null): string | null {
  if (!iso) return null;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return null;
  return formatLocalDatetimeInput(parsed);
}

const VARIANT_ACRONYMS: Record<string, string> = {
  odi: 'ODI',
  t10: 'T10',
  t20: 'T20',
  fiba: 'FIBA',
  nba: 'NBA',
  bo3: 'BO3',
  bo5: 'BO5',
  mlp: 'MLP',
  itf: 'ITF',
  utr: 'UTR',
  badmin: 'BWF',
};

function formatVariantLabel(variantId: string): string {
  return variantId
    .split('_')
    .map(token =>
      token
        .split('-')
        .map(part => {
          const lower = part.toLowerCase();
          if (VARIANT_ACRONYMS[lower]) return VARIANT_ACRONYMS[lower];
          if (/^\d+(v\d+|s)$/i.test(part)) return part;
          return part.charAt(0).toUpperCase() + part.slice(1).toLowerCase();
        })
        .join('-'),
    )
    .join(' ');
}

function getDefaultTeamsForSport(packId: string, variantId?: string): WizardDraft['teams'] {
  const upper = packId.toUpperCase();
  const varLower = (variantId || '').toLowerCase();
  const racketSports = new Set(['BADMINTON', 'TENNIS', 'PADEL', 'TABLE_TENNIS', 'PICKLEBALL']);

  if (upper === 'CRICKET') {
    return [
      { teamId: 'HOME', name: 'Home XI', shortName: 'HOM', colour: '#15803D' },
      { teamId: 'AWAY', name: 'Challengers', shortName: 'AWY', colour: '#1D4ED8' },
    ];
  }
  if (upper === 'FOOTBALL') {
    return [
      { teamId: 'HOME', name: 'Home FC', shortName: 'HOM', colour: '#15803D' },
      { teamId: 'AWAY', name: 'Challengers', shortName: 'AWY', colour: '#1D4ED8' },
    ];
  }
  if (racketSports.has(upper)) {
    if (varLower.includes('doubles') || varLower.includes('mixed')) {
      return [
        { teamId: 'HOME', name: 'Home Pair', shortName: 'HOM', colour: '#15803D' },
        { teamId: 'AWAY', name: 'Away Pair', shortName: 'AWY', colour: '#1D4ED8' },
      ];
    }
    return [
      { teamId: 'HOME', name: 'Player 1', shortName: 'P1', colour: '#15803D' },
      { teamId: 'AWAY', name: 'Player 2', shortName: 'P2', colour: '#1D4ED8' },
    ];
  }

  return [
    { teamId: 'HOME', name: 'Home Side', shortName: 'HOM', colour: '#15803D' },
    { teamId: 'AWAY', name: 'Challengers', shortName: 'AWY', colour: '#1D4ED8' },
  ];
}

const GENERIC_TEAM_NAMES = new Set([
  'Home XI',
  'Home FC',
  'Home Side',
  'Home Pair',
  'Away Pair',
  'Player 1',
  'Player 2',
  'Challengers',
  'Home',
]);

function isGenericOrInitialTeams(teams: WizardDraft['teams']): boolean {
  return (
    GENERIC_TEAM_NAMES.has(teams[0]?.name || '') && GENERIC_TEAM_NAMES.has(teams[1]?.name || '')
  );
}

function deriveTeamShortCode(name: string, fallback: string): string {
  const cleaned = name.replace(/[^a-zA-Z0-9\s]/g, ' ').trim();
  if (!cleaned) return fallback;
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return words
      .slice(0, 3)
      .map(w => w[0]!.toUpperCase())
      .join('');
  }
  return cleaned.slice(0, 3).toUpperCase();
}

function resolveSportAndPack(
  rawSport: string | undefined,
  catalogue: CatalogueSportItem[],
): { sportKey: string; packId: string } {
  const upper = String(rawSport || 'CRICKET')
    .trim()
    .toUpperCase();
  const matched = catalogue.find(
    s => s.key.toUpperCase() === upper || s.packId.toUpperCase() === upper,
  );
  if (matched) {
    return { sportKey: matched.key, packId: matched.packId };
  }
  try {
    defaultPackRegistry.get(upper);
    return { sportKey: upper, packId: upper };
  } catch {
    return { sportKey: 'CRICKET', packId: 'CRICKET' };
  }
}

function createInitialDraft(
  bookingId?: string,
  venueId = '',
  groundId = '',
  sportKey = 'CRICKET',
): WizardDraft {
  const upper = sportKey.toUpperCase();
  let pack = defaultPackRegistry.get('CRICKET');
  let resolvedPackId = 'CRICKET';
  try {
    pack = defaultPackRegistry.get(upper);
    resolvedPackId = pack.sportId;
  } catch {
    pack = defaultPackRegistry.get('CRICKET');
    resolvedPackId = 'CRICKET';
  }
  const firstVar = pack.variants[0]!;
  return {
    step: 1,
    bookingId,
    venueId,
    groundId,
    sport: upper,
    packId: resolvedPackId,
    variant: firstVar.variantId,
    depth: pack.defaultDepth || 'QUICK',
    config: pack.configSchema.parse(firstVar.configDefaults || {}),
    title: '',
    scheduledAtLocal: defaultLocalDatetime(),
    teams: getDefaultTeamsForSport(resolvedPackId, firstVar.variantId),
    participants: [],
    visibility: 'LINK',
  };
}

export default function NewMatchWizardPage() {
  const router = useRouter();
  const { resolvedTheme } = useTheme();
  const scoringTheme = resolvedTheme === 'dark' ? 'dark' : 'light';
  const perms = useScoringPermissions();

  const [bookingIdParam, setBookingIdParam] = useState<string | undefined>(undefined);
  const [urlVenueParam, setUrlVenueParam] = useState<string | undefined>(undefined);
  const [urlGroundParam, setUrlGroundParam] = useState<string | undefined>(undefined);
  const [urlSportParam, setUrlSportParam] = useState<string | undefined>(undefined);
  const [manualSportOverride, setManualSportOverride] = useState(false);
  const [draft, setDraft] = useState<WizardDraft>(() => createInitialDraft());
  const [draftHydrated, setDraftHydrated] = useState(false);

  // Squad input states
  const [newPlayerName, setNewPlayerName] = useState('');
  const [newPlayerTeamId, setNewPlayerTeamId] = useState<'HOME' | 'AWAY'>('HOME');
  const [newPlayerRole, setNewPlayerRole] = useState('STARTER');
  const [newPlayerIsMinor, setNewPlayerIsMinor] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Read bookingId, venueId, groundId, sport query params & restore sessionStorage-only draft cleanly
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const bId = params.get('bookingId') || undefined;
    const vId = params.get('venueId') || undefined;
    const gId = params.get('groundId') || undefined;
    const sp = params.get('sport') || undefined;
    setBookingIdParam(bId);
    setUrlVenueParam(vId);
    setUrlGroundParam(gId);
    setUrlSportParam(sp);

    try {
      const saved = window.sessionStorage.getItem(DRAFT_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as WizardDraft;
        const matchesBooking = !bId || parsed?.bookingId === bId;
        const matchesGround = !gId || parsed?.groundId === gId;
        if (parsed && typeof parsed === 'object' && matchesBooking && matchesGround) {
          setDraft({
            ...parsed,
            venueId: parsed.venueId || vId || '',
            groundId: parsed.groundId || gId || '',
          });
          setDraftHydrated(true);
          return;
        }
      }
    } catch {
      // ignore corrupted session draft
    }

    setDraft(createInitialDraft(bId, vId || '', gId || '', sp || 'CRICKET'));
    if (sp) setManualSportOverride(true);
    setDraftHydrated(true);
  }, []);

  // Persist wizard draft strictly in sessionStorage (zero persistence across browser sessions)
  useEffect(() => {
    if (!draftHydrated || typeof window === 'undefined') return;
    window.sessionStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draft));
  }, [draft, draftHydrated]);

  const sportsQuery = useSportsCatalogue();
  const venuesQuery = useOwnerVenues(perms.canCreate);
  const groundsQuery = useVenueGrounds(draft.venueId || undefined);
  const recentQuery = useRecentParticipants('', perms.canCreate);
  const suggestionsQuery = useMatchSuggestions(
    bookingIdParam || draft.bookingId,
    draft.groundId || undefined,
  );

  const enabledSports: CatalogueSportItem[] = useMemo(() => {
    const remote = (sportsQuery.data || []).filter(s => s.enabled).map(normalizeCatalogueSportItem);
    if (remote.length > 0) return remote;
    // Fallback strictly for offline UI render from pack registry
    return defaultPackRegistry.list().map(meta =>
      normalizeCatalogueSportItem({
        key: meta.sportId,
        packId: meta.sportId,
        packVersion: meta.packVersion,
        family: meta.family,
        category: meta.category,
        iconKey: meta.iconKey,
        enabled: true,
        defaultDepth: meta.defaultDepth || 'QUICK',
        supportedDepths: [...meta.supportedDepths],
        supportedTeamSizes: meta.supportedTeamSizes,
        variants: meta.variants,
        configSchema: meta.configSchema,
        defaultConfig: meta.defaultConfig,
      }),
    );
  }, [sportsQuery.data]);

  // Auto-select first venue/ground when loaded (respecting URL params)
  useEffect(() => {
    if (!draftHydrated) return;
    const venues = venuesQuery.data || [];
    if (!draft.venueId && venues.length > 0) {
      const targetVenue =
        (urlVenueParam && venues.find(v => (v._id || v.id) === urlVenueParam)) || venues[0];
      const firstId = targetVenue?._id || targetVenue?.id || '';
      if (firstId) setDraft(prev => ({ ...prev, venueId: firstId }));
    }
  }, [venuesQuery.data, draft.venueId, draftHydrated, urlVenueParam]);

  useEffect(() => {
    if (!draftHydrated) return;
    const grounds = groundsQuery.data || [];
    if (
      draft.venueId &&
      grounds.length > 0 &&
      !grounds.some(g => (g._id || g.id) === draft.groundId)
    ) {
      const targetGround =
        (urlGroundParam && grounds.find(g => (g._id || g.id) === urlGroundParam)) || grounds[0];
      const firstGround = targetGround?._id || targetGround?.id || '';
      if (firstGround) setDraft(prev => ({ ...prev, groundId: firstGround }));
    }
  }, [groundsQuery.data, draft.venueId, draft.groundId, draftHydrated, urlGroundParam]);

  // Apply smart suggestions from bookingId or ground change cleanly
  const [appliedSuggestionKey, setAppliedSuggestionKey] = useState<string>('');

  const applySuggestionData = (
    sug: NonNullable<typeof suggestionsQuery.data>,
    forceAll = false,
  ) => {
    setDraft(prev => {
      const resolved = resolveSportAndPack(
        sug.suggestedPack?.packId || sug.groundSport || prev.sport,
        enabledSports,
      );
      const packId = resolved.packId;
      const sportKey = sug.groundSport
        ? resolveSportAndPack(sug.groundSport, enabledSports).sportKey
        : resolved.sportKey;
      let parsedConfig = prev.config;
      let variant = sug.suggestedPack?.variant || prev.variant;
      try {
        const pack = defaultPackRegistry.get(packId);
        const varDef = pack.variants.find(v => v.variantId === variant) || pack.variants[0];
        variant = varDef?.variantId || variant;
        parsedConfig = pack.configSchema.parse(varDef?.configDefaults || {});
      } catch {
        // keep current
      }

      const nextParticipants: DraftParticipant[] =
        prev.participants.length > 0 && !forceAll
          ? prev.participants
          : (sug.suggestedParticipants || []).map(p => ({
              participantId: p.participantId,
              displayName: String(p.displayName || '').trim() || 'Host',
              teamId: p.teamId || 'HOME',
              role: p.role,
              isGuest: true,
              isMinor: false,
            }));

      const nextScheduled = isoToLocalDatetimeInput(sug.suggestedScheduledAt);
      const sportDefaults = getDefaultTeamsForSport(packId, variant);
      const nextTeams: WizardDraft['teams'] =
        sug.suggestedTeams && sug.suggestedTeams.length >= 2
          ? [
              {
                teamId: 'HOME',
                name:
                  packId !== 'CRICKET' && sug.suggestedTeams[0]!.name.endsWith(' XI')
                    ? `${sug.suggestedTeams[0]!.name.replace(/ XI$/, '')}'s Team`
                    : sug.suggestedTeams[0]!.name,
                shortName: sug.suggestedTeams[0]!.shortName,
                colour: prev.teams[0].colour,
              },
              {
                teamId: 'AWAY',
                name: sug.suggestedTeams[1]!.name,
                shortName: sug.suggestedTeams[1]!.shortName,
                colour: prev.teams[1].colour,
              },
            ]
          : isGenericOrInitialTeams(prev.teams)
            ? sportDefaults
            : prev.teams;

      return {
        ...prev,
        bookingId: bookingIdParam || sug.bookingId || prev.bookingId,
        venueId: sug.venueId || prev.venueId,
        groundId: sug.groundId || prev.groundId,
        sport: sportKey,
        packId,
        variant,
        depth: sug.suggestedPack?.recommendedDepth || prev.depth,
        config: parsedConfig,
        title: sug.suggestedTitle || prev.title,
        scheduledAtLocal: nextScheduled || prev.scheduledAtLocal,
        teams: nextTeams,
        participants: nextParticipants,
      };
    });
  };

  useEffect(() => {
    if (!draftHydrated) return;
    const sug = suggestionsQuery.data;
    const key = bookingIdParam
      ? `b:${bookingIdParam}`
      : draft.groundId && !manualSportOverride
        ? `g:${draft.groundId}`
        : '';
    if (!sug || !key || appliedSuggestionKey === key) return;
    setAppliedSuggestionKey(key);
    applySuggestionData(sug, Boolean(bookingIdParam));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    suggestionsQuery.data,
    bookingIdParam,
    draft.groundId,
    draftHydrated,
    appliedSuggestionKey,
    manualSportOverride,
  ]);

  const selectedCatalogueItem = useMemo(() => {
    return (
      enabledSports.find(s => s.key === draft.sport || s.packId === draft.packId) ||
      enabledSports[0]
    );
  }, [enabledSports, draft.sport, draft.packId]);

  const activePack = useMemo(() => {
    try {
      return defaultPackRegistry.get(draft.packId);
    } catch {
      return defaultPackRegistry.get('CRICKET');
    }
  }, [draft.packId]);

  // Live Zod validation of Step 2 rules config using the exact engine Zod schema
  const configValidation = useMemo(() => {
    const res = activePack.configSchema.safeParse(draft.config);
    if (res.success) return { valid: true, errors: {} as Record<string, string> };
    const errs: Record<string, string> = {};
    for (const issue of res.error.issues) {
      const pathKey = issue.path[0] ? String(issue.path[0]) : '_root';
      errs[pathKey] = issue.message;
    }
    return { valid: false, errors: errs };
  }, [activePack, draft.config]);

  const selectSportAndVariant = (sportKey: string, variantId?: string, fromUser = true) => {
    const item = enabledSports.find(s => s.key === sportKey) || selectedCatalogueItem;
    if (!item) return;
    if (fromUser) setManualSportOverride(true);
    const pack = defaultPackRegistry.get(item.packId);
    const chosenVar = pack.variants.find(v => v.variantId === variantId) || pack.variants[0];
    const parsedConfig = pack.configSchema.parse(chosenVar?.configDefaults || {});
    const resolvedVarId = chosenVar?.variantId || item.variants[0]?.variantId || 'default';
    setDraft(prev => ({
      ...prev,
      sport: item.key,
      packId: item.packId,
      variant: resolvedVarId,
      config: parsedConfig,
      teams: isGenericOrInitialTeams(prev.teams)
        ? getDefaultTeamsForSport(item.packId, resolvedVarId)
        : prev.teams,
    }));
    setNewPlayerRole(getRoleOptionsForPack(item.packId)[0] || 'STARTER');
  };

  const quickFillSquadSlots = () => {
    const activeVariant =
      activePack.variants.find(v => v.variantId === draft.variant) || activePack.variants[0];
    const targetPerSide = Math.max(
      1,
      Math.min(
        activePack.supportedTeamSizes.max || 11,
        activeVariant?.defaultTeamSize || activePack.supportedTeamSizes.min || 5,
      ),
    );
    const defaultRole = getRoleOptionsForPack(draft.packId)[0] || 'STARTER';
    const nextParticipants = [...draft.participants];

    for (const [sideIdx, teamId] of (['HOME', 'AWAY'] as const).entries()) {
      const existingCount = nextParticipants.filter(p => p.teamId === teamId).length;
      const prefix = draft.teams[sideIdx]?.shortName || (teamId === 'HOME' ? 'HOM' : 'AWY');
      for (let i = existingCount + 1; i <= targetPerSide; i++) {
        nextParticipants.push({
          participantId: `p_${teamId.toLowerCase()}_${Date.now()}_${i}`,
          displayName: `${prefix} Player ${i}`,
          teamId,
          role: defaultRole,
          isGuest: true,
          isMinor: false,
        });
      }
    }

    setDraft(prev => ({ ...prev, participants: nextParticipants }));
    toast.success(`Filled ${targetPerSide} players per side (${targetPerSide}v${targetPerSide}).`);
  };

  const swapTeams = () => {
    setDraft(prev => ({
      ...prev,
      teams: [
        { ...prev.teams[1], teamId: 'HOME' },
        { ...prev.teams[0], teamId: 'AWAY' },
      ],
      participants: prev.participants.map(p => ({
        ...p,
        teamId: p.teamId === 'HOME' ? 'AWAY' : 'HOME',
      })),
    }));
  };

  const resetRulesToVariantDefault = () => {
    const chosenVar =
      activePack.variants.find(v => v.variantId === draft.variant) || activePack.variants[0];
    setDraft(prev => ({
      ...prev,
      config: activePack.configSchema.parse(chosenVar?.configDefaults || {}),
    }));
  };

  const addParticipant = (
    nameRaw: string,
    teamId: 'HOME' | 'AWAY',
    isMinor: boolean,
    role?: string,
  ) => {
    const clean = nameRaw.trim();
    if (!clean) return;
    const id = `p_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setDraft(prev => ({
      ...prev,
      participants: [
        ...prev.participants,
        {
          participantId: id,
          displayName: clean,
          teamId,
          role,
          isGuest: true,
          isMinor,
        },
      ],
    }));
    setNewPlayerName('');
    setNewPlayerIsMinor(false);
  };

  const moveParticipant = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= draft.participants.length) return;
    setDraft(prev => {
      const next = [...prev.participants];
      const item = next[idx]!;
      next[idx] = next[target]!;
      next[target] = item;
      return { ...prev, participants: next };
    });
  };

  const handleSubmitCreate = async () => {
    setSubmitError(null);
    if (!draft.venueId || !draft.groundId) {
      setSubmitError('Please select a venue and ground in Step 1 before creating the match.');
      setDraft(prev => ({ ...prev, step: 1 }));
      return;
    }
    if (!configValidation.valid) {
      setSubmitError('Please resolve rule configuration errors in Step 2.');
      setDraft(prev => ({ ...prev, step: 2 }));
      return;
    }

    setSubmitting(true);
    try {
      const parsedConfig = activePack.configSchema.parse(draft.config);
      const scheduledIso = draft.scheduledAtLocal
        ? new Date(draft.scheduledAtLocal).toISOString()
        : new Date().toISOString();

      const res = await getScoringApi().createMatch({
        venueId: draft.venueId,
        groundId: draft.groundId,
        ...(draft.bookingId ? { bookingId: draft.bookingId } : {}),
        sport: draft.sport,
        variant: draft.variant,
        depth: draft.depth,
        configOverrides: parsedConfig,
        ...(draft.title.trim() ? { title: draft.title.trim() } : {}),
        scheduledAt: scheduledIso,
        teams: draft.teams,
        participants: draft.participants,
        visibility: draft.visibility,
      });

      const createdId = res?.match?._id || res?.match?.id;
      if (typeof window !== 'undefined') {
        window.sessionStorage.removeItem(DRAFT_STORAGE_KEY);
      }
      toast.success('Match created. Opening scoring console.');
      router.push(`/matches/${createdId}`);
    } catch (err: unknown) {
      if (isHttpStatusError(err, 403)) {
        setSubmitError(
          'You do not have permission to create matches at this venue (match:create required).',
        );
      } else {
        const msg = err instanceof Error ? err.message : undefined;
        setSubmitError(msg || 'Failed to create match. Check connection and try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (!perms.canCreate) {
    return (
      <div className="space-y-5">
        <Link
          href="/matches"
          className="inline-flex items-center gap-1.5 min-h-[42px] px-3 rounded-xl border border-border bg-card text-foreground text-sm font-semibold hover:bg-muted"
        >
          <ArrowLeft className="h-4 w-4 shrink-0" />
          <span>Back to Matches</span>
        </Link>
        <div className="rounded-2xl border border-destructive/40 bg-destructive/10 p-6 flex items-start gap-4">
          <ShieldOff className="h-6 w-6 text-destructive shrink-0 mt-0.5" />
          <div className="space-y-1.5">
            <h1 className="text-lg font-extrabold text-foreground">Cannot create matches (403)</h1>
            <p className="text-sm text-muted-foreground">
              Your account lacks `match:create` permission at this tenant.
            </p>
          </div>
        </div>
      </div>
    );
  }

  const teamSizeMin = activePack.supportedTeamSizes.min;
  const teamSizeMax = activePack.supportedTeamSizes.max;
  const homeCount = draft.participants.filter(p => p.teamId === 'HOME').length;
  const awayCount = draft.participants.filter(p => p.teamId === 'AWAY').length;
  const roleOptions = getRoleOptionsForPack(draft.packId);
  const selectedVenueObj = (venuesQuery.data || []).find(v => (v._id || v.id) === draft.venueId);
  const selectedGroundObj = (groundsQuery.data || []).find(g => (g._id || g.id) === draft.groundId);
  const groundRecommendedSportKey = (
    suggestionsQuery.data?.groundSport ||
    selectedGroundObj?.sport ||
    selectedGroundObj?.sports?.[0] ||
    ''
  ).toUpperCase();
  const activeSportLabel =
    selectedCatalogueItem?.label || selectedCatalogueItem?.name || draft.sport.replace(/_/g, ' ');
  const activeVariantMeta =
    activePack.variants.find(v => v.variantId === draft.variant) || activePack.variants[0];

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      <div>
        <Link
          href="/matches"
          className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-xl border border-border bg-card text-foreground text-xs font-semibold hover:bg-muted"
        >
          <ArrowLeft className="h-3.5 w-3.5 shrink-0" />
          <span>Back to Matches</span>
        </Link>
      </div>

      {/* Header + 6-Step Progress Rail */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-foreground">
              New match setup
            </h1>
            <p className="text-sm text-muted-foreground mt-1">
              {draft.bookingId
                ? 'Prefilled from confirmed booking. Adjust sport rules, teams, and squad before scoring.'
                : 'Configure sport rules, team colours, squad list, and privacy.'}
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              if (typeof window !== 'undefined') {
                window.sessionStorage.removeItem(DRAFT_STORAGE_KEY);
              }
              setManualSportOverride(Boolean(urlSportParam));
              setAppliedSuggestionKey('');
              setDraft(
                createInitialDraft(
                  bookingIdParam,
                  urlVenueParam || '',
                  urlGroundParam || '',
                  urlSportParam || 'CRICKET',
                ),
              );
              toast.success('Draft reset to smart defaults.');
            }}
            className="min-h-[44px] px-3.5 rounded-xl text-xs font-bold gap-1.5"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset draft</span>
          </Button>
        </div>

        {(draft.bookingId || bookingIdParam) && (
          <div className="rounded-2xl border border-primary/30 bg-primary/10 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start sm:items-center gap-2.5 text-xs sm:text-sm min-w-0">
              <CalendarClock className="h-4 w-4 text-primary shrink-0 mt-0.5 sm:mt-0" />
              <div className="min-w-0 text-foreground">
                <span className="font-extrabold">Linked Booking</span>
                {suggestionsQuery.isFetching && !suggestionsQuery.data ? (
                  <span className="ml-2 text-muted-foreground">
                    Loading booking sport, schedule &amp; host details…
                  </span>
                ) : suggestionsQuery.data ? (
                  <span className="ml-2 text-muted-foreground">
                    {selectedVenueObj?.name || 'Venue'} · {selectedGroundObj?.name || 'Pitch'}
                    {groundRecommendedSportKey ? ` (${groundRecommendedSportKey})` : ''} ·{' '}
                    {suggestionsQuery.data.suggestedParticipants?.[0]?.displayName || 'Customer'}
                  </span>
                ) : (
                  <span className="ml-2 text-muted-foreground">
                    Booking #{(draft.bookingId || bookingIdParam || '').slice(-6)}
                  </span>
                )}
              </div>
            </div>
            {suggestionsQuery.data && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setManualSportOverride(false);
                  applySuggestionData(suggestionsQuery.data!, true);
                  toast.success('Booking sport, time, teams, and rules synced.');
                }}
                className="min-h-[36px] px-3 rounded-xl text-xs font-bold gap-1.5 shrink-0"
              >
                <Sparkles className="h-3.5 w-3.5 text-primary" />
                <span>Sync booking defaults</span>
              </Button>
            )}
          </div>
        )}

        <nav aria-label="Setup wizard steps" className="flex flex-wrap items-center gap-1.5 pt-1">
          {STEPS.map(s => {
            const done = s.num < draft.step;
            const current = s.num === draft.step;
            return (
              <button
                key={s.num}
                type="button"
                onClick={() => setDraft(prev => ({ ...prev, step: s.num }))}
                className={`inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-xl text-xs sm:text-sm font-bold border transition-colors ${
                  current
                    ? 'bg-primary text-primary-foreground border-primary'
                    : done
                      ? 'bg-primary/10 text-primary border-primary/30 hover:bg-primary/15'
                      : 'bg-card text-muted-foreground border-border hover:bg-muted'
                }`}
              >
                {done && <Check className="h-3.5 w-3.5" />}
                <span>{s.title}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {submitError && (
        <div className="rounded-xl border border-destructive/50 bg-destructive/10 p-4 flex items-start gap-3 text-sm font-semibold text-destructive">
          <AlertCircle className="h-5 w-5 shrink-0 mt-0.5" />
          <span>{submitError}</span>
        </div>
      )}

      {/* Step 1: Venue, Ground, Sport & Variant */}
      {draft.step === 1 && (
        <section className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="space-y-1.5">
              <label htmlFor="wizard-venue" className="block text-sm font-bold text-foreground">
                Venue
              </label>
              <select
                id="wizard-venue"
                value={draft.venueId}
                onChange={e => {
                  setManualSportOverride(false);
                  setAppliedSuggestionKey('');
                  setDraft(prev => ({ ...prev, venueId: e.target.value, groundId: '' }));
                }}
                className="w-full min-h-[44px] rounded-xl border border-border bg-card text-foreground px-3 text-sm font-semibold [&>option]:bg-card [&>option]:text-foreground"
              >
                <option value="">Select venue…</option>
                {(venuesQuery.data || []).map(v => {
                  const id = v._id || v.id || '';
                  return (
                    <option key={id} value={id}>
                      {v.name}
                    </option>
                  );
                })}
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="wizard-ground" className="block text-sm font-bold text-foreground">
                Pitch / Court
              </label>
              <select
                id="wizard-ground"
                value={draft.groundId}
                onChange={e => {
                  const nextGroundId = e.target.value;
                  setManualSportOverride(false);
                  setAppliedSuggestionKey('');
                  setDraft(prev => ({ ...prev, groundId: nextGroundId }));
                }}
                className="w-full min-h-[44px] rounded-xl border border-border bg-card text-foreground px-3 text-sm font-semibold [&>option]:bg-card [&>option]:text-foreground"
              >
                <option value="">Select ground…</option>
                {(groundsQuery.data || []).map(g => {
                  const id = g._id || g.id || '';
                  const gSport = g.sport || g.sports?.[0];
                  return (
                    <option key={id} value={id}>
                      {g.name}
                      {gSport ? ` (${gSport})` : ''}
                    </option>
                  );
                })}
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="wizard-start" className="block text-sm font-bold text-foreground">
                Start time
              </label>
              <Input
                id="wizard-start"
                type="datetime-local"
                value={draft.scheduledAtLocal}
                onChange={e => setDraft(prev => ({ ...prev, scheduledAtLocal: e.target.value }))}
                className="min-h-[44px] bg-card text-foreground dark:[color-scheme:dark]"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="wizard-title" className="block text-sm font-bold text-foreground">
                Match title (optional)
              </label>
              <Input
                id="wizard-title"
                placeholder="e.g. Friday Night Box League"
                value={draft.title}
                onChange={e => setDraft(prev => ({ ...prev, title: e.target.value }))}
                className="min-h-[44px] bg-card text-foreground"
              />
            </div>
          </div>

          {/* Enabled Sport Tiles */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base sm:text-lg font-extrabold text-foreground">
                  Choose sport
                </h2>
                <p className="text-xs text-muted-foreground">
                  {groundRecommendedSportKey
                    ? `Selected pitch is configured for ${groundRecommendedSportKey.replace(/_/g, ' ')}. Pick any sport pack below to override.`
                    : 'Select the sport rules engine pack and format preset for this match.'}
                </p>
              </div>
              <span className="text-xs font-bold px-2.5 py-1 rounded-lg border border-border bg-card text-muted-foreground">
                {enabledSports.length} sport{enabledSports.length === 1 ? '' : 's'} ready
              </span>
            </div>

            <div className="grid grid-cols-1 xs:grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
              {enabledSports.map(s => {
                const selected = draft.sport === s.key || draft.packId === s.packId;
                const isPitchRecommended =
                  Boolean(groundRecommendedSportKey) &&
                  (s.key.toUpperCase() === groundRecommendedSportKey ||
                    s.packId.toUpperCase() === groundRecommendedSportKey);
                const sportDisplayName =
                  s.label || s.name || s.labels?.en || s.key.replace(/_/g, ' ');
                const teamMin = s.supportedTeamSizes?.min;
                const teamMax = s.supportedTeamSizes?.max;
                const sideSummary =
                  typeof teamMin === 'number' && typeof teamMax === 'number'
                    ? teamMin === teamMax
                      ? `${teamMin}/side`
                      : `${teamMin}–${teamMax}/side`
                    : null;

                return (
                  <button
                    key={s.key}
                    type="button"
                    onClick={() => selectSportAndVariant(s.key)}
                    aria-pressed={selected}
                    className={`min-h-[76px] rounded-2xl border p-3.5 text-left flex items-center gap-3 transition-all ${
                      selected
                        ? 'border-2 border-primary bg-primary/10 shadow-sm'
                        : 'border-border bg-card hover:bg-muted/80'
                    }`}
                  >
                    <div
                      className={`h-11 w-11 rounded-xl flex items-center justify-center shrink-0 ${
                        selected ? 'bg-primary text-primary-foreground' : 'bg-muted text-foreground'
                      }`}
                    >
                      <SportIcon sport={s.key} className="h-5 w-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="font-extrabold text-sm text-foreground truncate">
                          {sportDisplayName}
                        </span>
                        {isPitchRecommended && (
                          <span className="shrink-0 rounded-md bg-emerald-500/15 border border-emerald-500/30 px-1.5 py-0.5 text-[10px] font-bold text-emerald-400">
                            Pitch
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-muted-foreground truncate mt-0.5">
                        {s.variants.length} format{s.variants.length === 1 ? '' : 's'}
                        {sideSummary ? ` · ${sideSummary}` : ''}
                        {s.typicalDurationMinutes ? ` · ${s.typicalDurationMinutes}m` : ''}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Variant Selection */}
          {activePack.variants.length > 0 && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-extrabold text-foreground">
                  Format / preset · {activeSportLabel}
                </h2>
                <span className="text-xs font-semibold text-muted-foreground">
                  Recommended depth:{' '}
                  {selectedCatalogueItem?.defaultDepth || activePack.defaultDepth}
                </span>
              </div>
              <div className="flex flex-wrap gap-2.5">
                {activePack.variants.map(v => {
                  const active = draft.variant === v.variantId;
                  return (
                    <button
                      key={v.variantId}
                      type="button"
                      onClick={() => selectSportAndVariant(draft.sport, v.variantId)}
                      aria-pressed={active}
                      className={`min-h-[48px] px-4 rounded-xl border text-sm font-bold transition-colors ${
                        active
                          ? 'border-2 border-primary bg-primary text-primary-foreground'
                          : 'border-border bg-card text-foreground hover:bg-muted'
                      }`}
                    >
                      {formatVariantLabel(v.variantId)} · {v.defaultTeamSize}/side
                      {v.typicalDurationMinutes ? ` · ${v.typicalDurationMinutes}m` : ''}
                    </button>
                  );
                })}
              </div>

              <div className="rounded-xl border border-border bg-card/70 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm">
                <div className="text-foreground">
                  <span className="font-extrabold text-primary mr-1.5">Active rules:</span>
                  <span className="text-muted-foreground font-medium">
                    {summarizeMatchRules(draft.config, draft.packId)}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setDraft(prev => ({ ...prev, step: 2 }))}
                  className="text-xs font-bold text-primary hover:underline shrink-0"
                >
                  Customize rules &amp; depth →
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {/* Step 2: Depth & Schema-Driven Rules */}
      {draft.step === 2 && (
        <section className="space-y-6">
          <div className="space-y-3">
            <div>
              <h2 className="text-base sm:text-lg font-extrabold">Scoring depth</h2>
              <p className="text-xs sm:text-sm text-muted-foreground">
                Controls which player attribution prompts scorers see during live play.
              </p>
            </div>

            <div
              role="radiogroup"
              aria-label="Scoring depth"
              className="grid grid-cols-1 md:grid-cols-3 gap-3"
            >
              {DEPTH_CARDS.map(opt => {
                const selected = draft.depth === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => setDraft(prev => ({ ...prev, depth: opt.id }))}
                    className={`rounded-2xl p-4 text-left border transition-all flex flex-col justify-between gap-2 min-h-[116px] ${
                      selected
                        ? 'border-2 border-primary bg-primary/10 shadow-sm'
                        : 'border-border bg-card hover:bg-muted'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-base font-extrabold">{opt.title}</span>
                      <span
                        className={`h-5 w-5 rounded-full flex items-center justify-center border ${
                          selected
                            ? 'border-primary bg-primary text-primary-foreground'
                            : 'border-border bg-background'
                        }`}
                      >
                        {selected && <Check className="h-3.5 w-3.5" />}
                      </span>
                    </div>
                    <p className="text-xs sm:text-sm font-medium text-foreground/85">
                      {opt.summary}
                    </p>
                    <p className="text-xs text-muted-foreground">{opt.detail}</p>
                  </button>
                );
              })}
            </div>
          </div>

          <SchemaConfigForm
            jsonSchema={
              (selectedCatalogueItem?.configSchema as JsonConfigSchema) || { properties: {} }
            }
            config={draft.config}
            fieldErrors={configValidation.errors}
            onChange={nextCfg => setDraft(prev => ({ ...prev, config: nextCfg }))}
            onResetDefaults={resetRulesToVariantDefault}
            packLabel={`${draft.sport} (${draft.variant})`}
          />
        </section>
      )}

      {/* Step 3: Teams & Contrasting Colours */}
      {draft.step === 3 && (
        <section className="space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-base sm:text-lg font-extrabold text-foreground">
                Teams &amp; colours
              </h2>
              <p className="text-xs sm:text-sm text-muted-foreground">
                Team badges are checked against WCAG 2.1 AA contrast across Light, Dark, and
                Sunlight modes.
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              onClick={swapTeams}
              className="min-h-[40px] px-3 rounded-xl text-xs font-bold gap-1.5"
            >
              <ArrowLeftRight className="h-3.5 w-3.5" />
              <span>Swap Home / Away</span>
            </Button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {([0, 1] as const).map(idx => {
              const team = draft.teams[idx];
              const tok = getTeamContrastToken(team.colour, scoringTheme);
              return (
                <div
                  key={team.teamId}
                  data-scoring-card=""
                  className="rounded-2xl border border-border bg-card p-4 space-y-4"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-extrabold">
                      {idx === 0 ? 'Team 1 (Home / First)' : 'Team 2 (Away / Second)'}
                    </span>
                    <span
                      className="px-2.5 py-0.5 rounded font-mono text-xs font-extrabold"
                      style={{ backgroundColor: tok.pillBgHex, color: tok.pillFgHex }}
                    >
                      {team.shortName || 'TM'} · {tok.contrastRatio.toFixed(1)}:1 AA
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="sm:col-span-2 space-y-1">
                      <label htmlFor={`team-name-${idx}`} className="text-xs font-bold">
                        Team name
                      </label>
                      <Input
                        id={`team-name-${idx}`}
                        value={team.name}
                        maxLength={80}
                        onChange={e => {
                          const val = e.target.value;
                          setDraft(prev => {
                            const next = [...prev.teams] as WizardDraft['teams'];
                            const cur = next[idx];
                            const fallback = idx === 0 ? 'HOM' : 'AWY';
                            const prevAuto = deriveTeamShortCode(cur.name, fallback);
                            const shouldAuto =
                              !cur.shortName ||
                              cur.shortName === 'HOM' ||
                              cur.shortName === 'AWY' ||
                              cur.shortName === 'P1' ||
                              cur.shortName === 'P2' ||
                              cur.shortName === prevAuto;
                            next[idx] = {
                              ...cur,
                              name: val,
                              shortName: shouldAuto
                                ? deriveTeamShortCode(val, fallback)
                                : cur.shortName,
                            };
                            return { ...prev, teams: next };
                          });
                        }}
                        className="min-h-[44px]"
                      />
                    </div>
                    <div className="space-y-1">
                      <label htmlFor={`team-short-${idx}`} className="text-xs font-bold">
                        Short code
                      </label>
                      <Input
                        id={`team-short-${idx}`}
                        value={team.shortName}
                        maxLength={6}
                        onChange={e => {
                          const val = e.target.value.toUpperCase();
                          setDraft(prev => {
                            const next = [...prev.teams] as WizardDraft['teams'];
                            next[idx] = { ...next[idx], shortName: val };
                            return { ...prev, teams: next };
                          });
                        }}
                        className="min-h-[44px] font-mono uppercase"
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="text-xs font-bold">Team colour</div>
                    <div className="flex flex-wrap items-center gap-2">
                      {SWATCH_COLOURS.map(hex => {
                        const active = team.colour.toLowerCase() === hex.toLowerCase();
                        return (
                          <button
                            key={hex}
                            type="button"
                            aria-label={`Select colour ${hex} for team ${idx + 1}`}
                            onClick={() =>
                              setDraft(prev => {
                                const next = [...prev.teams] as WizardDraft['teams'];
                                next[idx] = { ...next[idx], colour: hex };
                                return { ...prev, teams: next };
                              })
                            }
                            style={{ backgroundColor: hex }}
                            className={`h-11 w-11 rounded-xl border-2 transition-transform ${
                              active ? 'border-foreground scale-105' : 'border-transparent'
                            }`}
                          />
                        );
                      })}
                      <input
                        type="color"
                        aria-label={`Custom colour for team ${idx + 1}`}
                        value={team.colour}
                        onChange={e =>
                          setDraft(prev => {
                            const next = [...prev.teams] as WizardDraft['teams'];
                            next[idx] = { ...next[idx], colour: e.target.value };
                            return { ...prev, teams: next };
                          })
                        }
                        className="h-11 w-11 rounded-xl cursor-pointer border border-border bg-transparent p-1"
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Step 4: Squad, Guest Players & Minor Privacy (Never Phones!) */}
      {draft.step === 4 && (
        <section className="space-y-5">
          <div>
            <h2 className="text-base sm:text-lg font-extrabold">
              Squad &amp; batting / starting order
            </h2>
            <p className="text-xs sm:text-sm text-muted-foreground">
              Add player display names only (never phone numbers). Recommended {teamSizeMin}–
              {teamSizeMax} players per side; optional for Quick mode.
            </p>
          </div>

          {/* Quick-add form */}
          <div className="rounded-2xl border border-border bg-card p-4 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
              <div className="sm:col-span-5 space-y-1">
                <label htmlFor="player-name-input" className="text-xs font-bold">
                  Player name
                </label>
                <Input
                  id="player-name-input"
                  placeholder="e.g. Arjun K."
                  value={newPlayerName}
                  onChange={e => setNewPlayerName(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addParticipant(
                        newPlayerName,
                        newPlayerTeamId,
                        newPlayerIsMinor,
                        newPlayerRole,
                      );
                    }
                  }}
                  className="min-h-[44px]"
                />
              </div>

              <div className="sm:col-span-3 space-y-1">
                <label htmlFor="player-team-select" className="text-xs font-bold">
                  Team
                </label>
                <select
                  id="player-team-select"
                  value={newPlayerTeamId}
                  onChange={e => setNewPlayerTeamId(e.target.value as 'HOME' | 'AWAY')}
                  className="w-full min-h-[44px] rounded-xl border border-border bg-background px-3 text-sm font-semibold"
                >
                  <option value="HOME">{draft.teams[0].name}</option>
                  <option value="AWAY">{draft.teams[1].name}</option>
                </select>
              </div>

              <div className="sm:col-span-2 space-y-1">
                <label htmlFor="player-role-select" className="text-xs font-bold">
                  Role
                </label>
                <select
                  id="player-role-select"
                  value={newPlayerRole}
                  onChange={e => setNewPlayerRole(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-border bg-background px-2 text-xs font-semibold"
                >
                  {roleOptions.map(r => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-2">
                <Button
                  type="button"
                  onClick={() =>
                    addParticipant(newPlayerName, newPlayerTeamId, newPlayerIsMinor, newPlayerRole)
                  }
                  className="w-full min-h-[44px] rounded-xl font-bold gap-1.5"
                >
                  <UserPlus className="h-4 w-4" />
                  <span>Add</span>
                </Button>
              </div>
            </div>

            <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
              <input
                type="checkbox"
                checked={newPlayerIsMinor}
                onChange={e => setNewPlayerIsMinor(e.target.checked)}
                className="h-4 w-4 rounded border-border accent-primary"
              />
              <span>
                Player is under 18 (masks last name &amp; excludes match from public discovery)
              </span>
            </label>

            {/* Recent Tenant Participant Suggestions */}
            {recentQuery.data?.data && recentQuery.data.data.length > 0 && (
              <div className="pt-2 border-t border-border space-y-2">
                <div className="text-xs font-bold text-muted-foreground">
                  Quick add from recent matches at this turf (
                  {newPlayerTeamId === 'HOME' ? draft.teams[0].shortName : draft.teams[1].shortName}
                  ):
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {recentQuery.data.data.slice(0, 12).map(rp => (
                    <button
                      key={`${rp.displayName}-${rp.isMinor}`}
                      type="button"
                      onClick={() =>
                        addParticipant(
                          rp.displayName,
                          newPlayerTeamId,
                          rp.isMinor,
                          rp.role || newPlayerRole,
                        )
                      }
                      className="min-h-[44px] px-3 rounded-xl border border-border bg-background hover:bg-muted text-xs font-bold inline-flex items-center gap-1"
                    >
                      <Plus className="h-3 w-3" />
                      <span>{rp.displayName}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Squad Team Counts & Ordered Roster */}
          <div className="flex flex-wrap items-center justify-between gap-3 text-xs font-bold">
            <div className="flex flex-wrap items-center gap-3">
              <span className="px-3 py-1.5 rounded-lg border border-border bg-card text-foreground">
                {draft.teams[0].shortName}: {homeCount} player{homeCount === 1 ? '' : 's'}
              </span>
              <span className="px-3 py-1.5 rounded-lg border border-border bg-card text-foreground">
                {draft.teams[1].shortName}: {awayCount} player{awayCount === 1 ? '' : 's'}
              </span>
              {draft.depth !== 'QUICK' && (homeCount < teamSizeMin || awayCount < teamSizeMin) && (
                <span className="text-amber-600 dark:text-amber-400">
                  Add at least {teamSizeMin} players per side or switch to Quick depth if teams are
                  not finalized yet.
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={quickFillSquadSlots}
                className="min-h-[36px] px-3 rounded-xl text-xs font-bold gap-1.5"
              >
                <Users className="h-3.5 w-3.5" />
                <span>
                  Fill {activeVariantMeta?.defaultTeamSize || teamSizeMin}v
                  {activeVariantMeta?.defaultTeamSize || teamSizeMin} placeholders
                </span>
              </Button>
              {draft.participants.length > 0 && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setDraft(prev => ({ ...prev, participants: [] }))}
                  className="min-h-[36px] px-3 rounded-xl text-xs font-bold text-destructive hover:bg-destructive/10"
                >
                  Clear squad
                </Button>
              )}
            </div>
          </div>

          {draft.participants.length > 0 && (
            <div className="rounded-2xl border border-border bg-card divide-y divide-border">
              {draft.participants.map((p, idx) => (
                <div
                  key={p.participantId}
                  className="p-3 flex items-center justify-between gap-2 text-sm"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="scoring-tabular font-mono text-xs font-bold px-2 py-0.5 rounded bg-muted">
                      #{idx + 1}
                    </span>
                    <span className="font-bold truncate">{p.displayName}</span>
                    <span className="text-xs px-2 py-0.5 rounded border border-border font-semibold">
                      {p.teamId === 'HOME' ? draft.teams[0].shortName : draft.teams[1].shortName}
                    </span>
                    {p.role && (
                      <span className="text-xs text-muted-foreground font-semibold">{p.role}</span>
                    )}
                    {p.isMinor && (
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300">
                        Minor
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      aria-label={`Move ${p.displayName} up`}
                      onClick={() => moveParticipant(idx, -1)}
                      disabled={idx === 0}
                      className="min-h-[44px] min-w-[44px] rounded-xl border border-border hover:bg-muted disabled:opacity-40 inline-flex items-center justify-center"
                    >
                      <ArrowUp className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Move ${p.displayName} down`}
                      onClick={() => moveParticipant(idx, 1)}
                      disabled={idx === draft.participants.length - 1}
                      className="min-h-[44px] min-w-[44px] rounded-xl border border-border hover:bg-muted disabled:opacity-40 inline-flex items-center justify-center"
                    >
                      <ArrowDown className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Remove ${p.displayName}`}
                      onClick={() =>
                        setDraft(prev => ({
                          ...prev,
                          participants: prev.participants.filter(
                            x => x.participantId !== p.participantId,
                          ),
                        }))
                      }
                      className="min-h-[44px] min-w-[44px] rounded-xl border border-border hover:bg-destructive/10 text-destructive inline-flex items-center justify-center"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Step 5: Visibility & Privacy */}
      {draft.step === 5 && (
        <section className="space-y-4">
          <div>
            <h2 className="text-base sm:text-lg font-extrabold">Visibility &amp; sharing</h2>
            <p className="text-xs sm:text-sm text-muted-foreground">
              Choose who can open the live scoreboard. Share tokens are generated once the match is
              created.
            </p>
          </div>

          <div
            role="radiogroup"
            aria-label="Match visibility"
            className="grid grid-cols-1 md:grid-cols-2 gap-3"
          >
            {VISIBILITY_OPTIONS.map(opt => {
              const selected = draft.visibility === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => setDraft(prev => ({ ...prev, visibility: opt.id }))}
                  className={`rounded-2xl p-4 text-left border transition-all space-y-2 min-h-[104px] ${
                    selected
                      ? 'border-2 border-primary bg-primary/10'
                      : 'border-border bg-card hover:bg-muted'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-extrabold text-sm sm:text-base inline-flex items-center gap-2">
                      <Eye className="h-4 w-4 text-primary" />
                      <span>{opt.title}</span>
                    </span>
                    <span
                      className={`h-5 w-5 rounded-full flex items-center justify-center border ${
                        selected
                          ? 'border-primary bg-primary text-primary-foreground'
                          : 'border-border bg-background'
                      }`}
                    >
                      {selected && <Check className="h-3.5 w-3.5" />}
                    </span>
                  </div>
                  <p className="text-xs sm:text-sm text-muted-foreground">{opt.desc}</p>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Step 6: Review & Create */}
      {draft.step === 6 && (
        <section className="space-y-4">
          <h2 className="text-base sm:text-lg font-extrabold text-foreground">
            Review &amp; open scoring pad
          </h2>

          <div className="rounded-2xl border border-border bg-card p-4 sm:p-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
              <div>
                <div className="text-xs font-bold text-muted-foreground">Sport &amp; format</div>
                <div className="font-extrabold mt-0.5 text-foreground">
                  {activeSportLabel} · {formatVariantLabel(draft.variant)} · Depth: {draft.depth}
                </div>
              </div>
              <div>
                <div className="text-xs font-bold text-muted-foreground">Venue &amp; pitch</div>
                <div className="font-extrabold mt-0.5 text-foreground">
                  {selectedVenueObj?.name || 'Venue selected'} ·{' '}
                  {selectedGroundObj?.name || 'Ground selected'}
                </div>
              </div>
              <div>
                <div className="text-xs font-bold text-muted-foreground">Match title</div>
                <div className="font-bold mt-0.5 text-foreground">
                  {draft.title.trim() || `${draft.teams[0].name} vs ${draft.teams[1].name}`}
                </div>
              </div>
              <div>
                <div className="text-xs font-bold text-muted-foreground">Start time</div>
                <div className="font-bold mt-0.5 text-foreground">
                  {draft.scheduledAtLocal
                    ? new Date(draft.scheduledAtLocal).toLocaleString('en-IN', {
                        dateStyle: 'medium',
                        timeStyle: 'short',
                      })
                    : 'Starts immediately'}
                </div>
              </div>
              <div className="sm:col-span-2">
                <div className="text-xs font-bold text-muted-foreground">House rules</div>
                <div className="font-semibold mt-0.5 text-foreground">
                  {summarizeMatchRules(draft.config, draft.packId)}
                </div>
              </div>
              <div>
                <div className="text-xs font-bold text-muted-foreground">Teams</div>
                <div className="font-bold mt-0.5 text-foreground">
                  {draft.teams[0].name} ({draft.teams[0].shortName}) vs {draft.teams[1].name} (
                  {draft.teams[1].shortName})
                </div>
              </div>
              <div>
                <div className="text-xs font-bold text-muted-foreground">
                  Squad &amp; visibility
                </div>
                <div className="font-bold mt-0.5 inline-flex items-center gap-1.5 text-foreground">
                  <ShieldCheck className="h-4 w-4 text-primary" />
                  <span>
                    {homeCount} + {awayCount} ({draft.participants.length} players) ·{' '}
                    {draft.visibility}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Wizard Footer Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-border">
        {draft.step > 1 ? (
          <Button
            type="button"
            variant="outline"
            onClick={() => setDraft(prev => ({ ...prev, step: prev.step - 1 }))}
            className="min-h-[48px] px-4 rounded-xl font-bold gap-2"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back</span>
          </Button>
        ) : (
          <Link
            href="/matches"
            className="inline-flex items-center gap-2 min-h-[48px] px-4 rounded-xl border border-border bg-card hover:bg-muted text-foreground text-sm font-bold"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Matches</span>
          </Link>
        )}

        <div className="flex flex-wrap items-center gap-2.5 ml-auto">
          {draft.step === 1 && draft.venueId && draft.groundId && configValidation.valid && (
            <Button
              type="button"
              variant="outline"
              disabled={submitting}
              onClick={handleSubmitCreate}
              className="min-h-[48px] px-4 rounded-xl font-bold gap-2 border-primary/40 text-primary hover:bg-primary/10"
            >
              <Play className="h-4 w-4" />
              <span>{submitting ? 'Creating…' : 'Quick start scoring'}</span>
            </Button>
          )}

          {draft.step < 6 ? (
            <Button
              type="button"
              disabled={draft.step === 2 && !configValidation.valid}
              onClick={() => setDraft(prev => ({ ...prev, step: prev.step + 1 }))}
              className="min-h-[48px] px-5 rounded-xl font-bold gap-2"
            >
              <span>Continue</span>
              <ArrowRight className="h-4 w-4" />
            </Button>
          ) : (
            <Button
              type="button"
              disabled={submitting}
              onClick={handleSubmitCreate}
              className="min-h-[52px] px-6 rounded-xl font-extrabold gap-2 text-base"
            >
              <Play className="h-4 w-4" />
              <span>{submitting ? 'Creating match…' : 'Create & open scoring pad'}</span>
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
