'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  Eye,
  Play,
  Plus,
  ShieldCheck,
  ShieldOff,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { defaultPackRegistry } from '@turfhub/scoring-engine';
import type { MatchVisibility, ScoringDepth } from '@turfhub/api-client';
import { SportIcon } from '@/components/common/SportIcon';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import {
  ScoringConsoleToolbar,
  useDesignGatePreferences,
} from '@/components/scoring/ScoringConsoleToolbar';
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
  useMatchSuggestions,
  useOwnerVenues,
  useRecentParticipants,
  useSportsCatalogue,
  useVenueGrounds,
} from '@/lib/scoring/hooks';
import { toast } from 'sonner';

const DRAFT_STORAGE_KEY = 'turfhub_match_wizard_draft_v1';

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

function defaultLocalDatetime(): string {
  const d = new Date(Date.now() + 10 * 60_000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours(),
  )}:${pad(d.getMinutes())}`;
}

function createInitialDraft(bookingId?: string): WizardDraft {
  const defaultPack = defaultPackRegistry.get('CRICKET');
  const firstVar = defaultPack.variants[0]!;
  return {
    step: 1,
    bookingId,
    venueId: '',
    groundId: '',
    sport: 'CRICKET',
    packId: 'CRICKET',
    variant: firstVar.variantId,
    depth: 'QUICK',
    config: defaultPack.configSchema.parse(firstVar.configDefaults || {}),
    title: '',
    scheduledAtLocal: defaultLocalDatetime(),
    teams: [
      { teamId: 'HOME', name: 'Home XI', shortName: 'HOM', colour: '#15803D' },
      { teamId: 'AWAY', name: 'Challengers', shortName: 'AWY', colour: '#1D4ED8' },
    ],
    participants: [],
    visibility: 'LINK',
  };
}

export default function NewMatchWizardPage() {
  const router = useRouter();
  const { scoringTheme, setScoringTheme, lang, setLang } = useDesignGatePreferences();
  const perms = useScoringPermissions();

  const [bookingIdParam, setBookingIdParam] = useState<string | undefined>(undefined);
  const [draft, setDraft] = useState<WizardDraft>(() => createInitialDraft());
  const [draftHydrated, setDraftHydrated] = useState(false);

  // Squad input states
  const [newPlayerName, setNewPlayerName] = useState('');
  const [newPlayerTeamId, setNewPlayerTeamId] = useState<'HOME' | 'AWAY'>('HOME');
  const [newPlayerRole, setNewPlayerRole] = useState('STARTER');
  const [newPlayerIsMinor, setNewPlayerIsMinor] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Read bookingId query param & restore sessionStorage-only draft cleanly
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const bId = params.get('bookingId') || undefined;
    setBookingIdParam(bId);

    try {
      const saved = window.sessionStorage.getItem(DRAFT_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as WizardDraft;
        if (parsed && typeof parsed === 'object' && (!bId || parsed.bookingId === bId)) {
          setDraft(parsed);
        } else if (bId) {
          setDraft(createInitialDraft(bId));
        }
      } else if (bId) {
        setDraft(createInitialDraft(bId));
      }
    } catch {
      // ignore corrupted session draft
    }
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

  // Auto-select first venue/ground when loaded
  useEffect(() => {
    if (!draftHydrated) return;
    const venues = venuesQuery.data || [];
    if (!draft.venueId && venues.length > 0) {
      const firstId = venues[0]!._id || venues[0]!.id || '';
      if (firstId) setDraft(prev => ({ ...prev, venueId: firstId }));
    }
  }, [venuesQuery.data, draft.venueId, draftHydrated]);

  useEffect(() => {
    if (!draftHydrated) return;
    const grounds = groundsQuery.data || [];
    if (
      draft.venueId &&
      grounds.length > 0 &&
      !grounds.some(g => (g._id || g.id) === draft.groundId)
    ) {
      const firstGround = grounds[0]!._id || grounds[0]!.id || '';
      if (firstGround) setDraft(prev => ({ ...prev, groundId: firstGround }));
    }
  }, [groundsQuery.data, draft.venueId, draft.groundId, draftHydrated]);

  // Apply smart suggestions from bookingId when fetched
  const [appliedSuggestionKey, setAppliedSuggestionKey] = useState<string>('');
  useEffect(() => {
    const sug = suggestionsQuery.data;
    const key = bookingIdParam ? `b:${bookingIdParam}` : '';
    if (!sug || !key || appliedSuggestionKey === key) return;
    setAppliedSuggestionKey(key);

    setDraft(prev => {
      const packId = sug.suggestedPack?.packId || prev.packId;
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
        prev.participants.length > 0
          ? prev.participants
          : (sug.suggestedParticipants || []).map(p => ({
              participantId: p.participantId,
              displayName: String(p.displayName || '').split(/\s+/)[0] || 'Host',
              teamId: p.teamId || 'HOME',
              role: p.role,
              isGuest: true,
              isMinor: false,
            }));

      return {
        ...prev,
        bookingId: bookingIdParam,
        venueId: sug.venueId || prev.venueId,
        groundId: sug.groundId || prev.groundId,
        sport: sug.groundSport || packId,
        packId,
        variant,
        config: parsedConfig,
        title: sug.suggestedTitle || prev.title,
        teams:
          sug.suggestedTeams && sug.suggestedTeams.length >= 2
            ? [
                {
                  teamId: 'HOME',
                  name: sug.suggestedTeams[0]!.name,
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
            : prev.teams,
        participants: nextParticipants,
      };
    });
  }, [suggestionsQuery.data, bookingIdParam, appliedSuggestionKey]);

  const enabledSports: CatalogueSportItem[] = useMemo(() => {
    const remote = (sportsQuery.data || []).filter(s => s.enabled);
    if (remote.length > 0) return remote;
    // Fallback strictly for offline UI render from pack registry
    return defaultPackRegistry.list().map(meta => ({
      key: meta.sportId,
      label: meta.sportId.replace(/_/g, ' '),
      packId: meta.sportId,
      packVersion: meta.packVersion,
      family: meta.family,
      category: meta.category,
      iconKey: meta.iconKey,
      enabled: true,
      defaultDepth: 'QUICK' as ScoringDepth,
      supportedDepths: [...meta.supportedDepths],
      supportedTeamSizes: meta.supportedTeamSizes,
      variants: meta.variants as unknown as CatalogueVariant[],
      configSchema: meta.configSchema as unknown as CatalogueSportItem['configSchema'],
      defaultConfig: meta.defaultConfig,
    }));
  }, [sportsQuery.data]);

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

  const selectSportAndVariant = (sportKey: string, variantId?: string) => {
    const item = enabledSports.find(s => s.key === sportKey) || selectedCatalogueItem;
    if (!item) return;
    const pack = defaultPackRegistry.get(item.packId);
    const chosenVar = pack.variants.find(v => v.variantId === variantId) || pack.variants[0];
    const parsedConfig = pack.configSchema.parse(chosenVar?.configDefaults || {});
    setDraft(prev => ({
      ...prev,
      sport: item.key,
      packId: item.packId,
      variant: chosenVar?.variantId || item.variants[0]?.variantId || 'default',
      config: parsedConfig,
    }));
    setNewPlayerRole(getRoleOptionsForPack(item.packId)[0] || 'STARTER');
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
      router.push(`/owner/matches/${createdId}`);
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

  const querySuffix = scoringTheme !== 'light' ? `?theme=${scoringTheme}` : '';

  if (!perms.canCreate) {
    return (
      <div
        data-scoring-console=""
        data-scoring-theme={scoringTheme}
        lang="en"
        className="min-h-full rounded-2xl bg-background text-foreground p-4 sm:p-6 space-y-5 border border-border"
      >
        <ScoringConsoleToolbar
          scoringTheme={scoringTheme}
          onScoringThemeChange={setScoringTheme}
          lang={lang}
          onLangChange={setLang}
          backHref={`/owner/matches${querySuffix}`}
          showLeaseStatus={false}
        />
        <div className="rounded-2xl border border-destructive/40 bg-destructive/10 p-6 flex items-start gap-4">
          <ShieldOff className="h-6 w-6 text-destructive shrink-0 mt-0.5" />
          <div className="space-y-1.5">
            <h1 className="text-lg font-extrabold">Cannot create matches (403)</h1>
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

  return (
    <div
      data-scoring-console=""
      data-scoring-theme={scoringTheme}
      lang="en"
      className="min-h-full rounded-2xl bg-background text-foreground p-3 sm:p-6 space-y-6 border border-border"
    >
      <ScoringConsoleToolbar
        scoringTheme={scoringTheme}
        onScoringThemeChange={setScoringTheme}
        lang={lang}
        onLangChange={setLang}
        backHref={`/owner/matches${querySuffix}`}
        showLeaseStatus={false}
      />

      {/* Header + 6-Step Progress Rail */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight">New match setup</h1>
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
              setDraft(createInitialDraft(bookingIdParam));
            }}
            className="min-h-[44px] px-3.5 rounded-xl text-xs font-bold"
          >
            Reset draft
          </Button>
        </div>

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
              <label htmlFor="wizard-venue" className="block text-sm font-bold">
                Venue
              </label>
              <select
                id="wizard-venue"
                value={draft.venueId}
                onChange={e =>
                  setDraft(prev => ({ ...prev, venueId: e.target.value, groundId: '' }))
                }
                className="w-full min-h-[44px] rounded-xl border border-border bg-card px-3 text-sm font-semibold"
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
              <label htmlFor="wizard-ground" className="block text-sm font-bold">
                Pitch / Court
              </label>
              <select
                id="wizard-ground"
                value={draft.groundId}
                onChange={e => setDraft(prev => ({ ...prev, groundId: e.target.value }))}
                className="w-full min-h-[44px] rounded-xl border border-border bg-card px-3 text-sm font-semibold"
              >
                <option value="">Select ground…</option>
                {(groundsQuery.data || []).map(g => {
                  const id = g._id || g.id || '';
                  return (
                    <option key={id} value={id}>
                      {g.name}
                    </option>
                  );
                })}
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="wizard-start" className="block text-sm font-bold">
                Start time
              </label>
              <Input
                id="wizard-start"
                type="datetime-local"
                value={draft.scheduledAtLocal}
                onChange={e => setDraft(prev => ({ ...prev, scheduledAtLocal: e.target.value }))}
                className="min-h-[44px]"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="wizard-title" className="block text-sm font-bold">
                Match title (optional)
              </label>
              <Input
                id="wizard-title"
                placeholder="e.g. Friday Night Box League"
                value={draft.title}
                onChange={e => setDraft(prev => ({ ...prev, title: e.target.value }))}
                className="min-h-[44px]"
              />
            </div>
          </div>

          {/* Enabled Sport Tiles */}
          <div className="space-y-3">
            <h2 className="text-base sm:text-lg font-extrabold">Choose sport</h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
              {enabledSports.map(s => {
                const selected = draft.sport === s.key || draft.packId === s.packId;
                return (
                  <button
                    key={s.key}
                    type="button"
                    onClick={() => selectSportAndVariant(s.key)}
                    className={`min-h-[72px] rounded-2xl border p-3.5 text-left flex items-center gap-3 transition-all ${
                      selected
                        ? 'border-2 border-primary bg-primary/10'
                        : 'border-border bg-card hover:bg-muted'
                    }`}
                  >
                    <div
                      className={`h-10 w-10 rounded-xl flex items-center justify-center shrink-0 ${
                        selected ? 'bg-primary text-primary-foreground' : 'bg-muted text-foreground'
                      }`}
                    >
                      <SportIcon sport={s.key} className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="font-extrabold text-sm truncate">{s.label}</div>
                      <div className="text-xs text-muted-foreground">
                        {s.variants.length} format{s.variants.length === 1 ? '' : 's'}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Variant Selection */}
          {activePack.variants.length > 0 && (
            <div className="space-y-2.5">
              <h2 className="text-base font-extrabold">Format / preset</h2>
              <div className="flex flex-wrap gap-2.5">
                {activePack.variants.map(v => {
                  const active = draft.variant === v.variantId;
                  return (
                    <button
                      key={v.variantId}
                      type="button"
                      onClick={() => selectSportAndVariant(draft.sport, v.variantId)}
                      className={`min-h-[48px] px-4 rounded-xl border text-sm font-bold transition-colors ${
                        active
                          ? 'border-2 border-primary bg-primary text-primary-foreground'
                          : 'border-border bg-card hover:bg-muted'
                      }`}
                    >
                      {v.variantId.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase())} ·{' '}
                      {v.defaultTeamSize}/side
                    </button>
                  );
                })}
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
          <div>
            <h2 className="text-base sm:text-lg font-extrabold">Teams &amp; colours</h2>
            <p className="text-xs sm:text-sm text-muted-foreground">
              Team badges are checked against WCAG 2.1 AA contrast across Light, Dark, and Sunlight
              modes.
            </p>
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
                            next[idx] = { ...next[idx], name: val };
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
          <div className="flex flex-wrap items-center gap-3 text-xs font-bold">
            <span className="px-3 py-1.5 rounded-lg border border-border bg-card">
              {draft.teams[0].shortName}: {homeCount} player{homeCount === 1 ? '' : 's'}
            </span>
            <span className="px-3 py-1.5 rounded-lg border border-border bg-card">
              {draft.teams[1].shortName}: {awayCount} player{awayCount === 1 ? '' : 's'}
            </span>
            {draft.depth !== 'QUICK' && (homeCount < teamSizeMin || awayCount < teamSizeMin) && (
              <span className="text-amber-600 dark:text-amber-400">
                Add at least {teamSizeMin} players per side or switch to Quick depth if teams are
                not finalized yet.
              </span>
            )}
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
          <h2 className="text-base sm:text-lg font-extrabold">Review &amp; open scoring pad</h2>

          <div className="rounded-2xl border border-border bg-card p-4 sm:p-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
              <div>
                <div className="text-xs font-bold text-muted-foreground">Sport &amp; format</div>
                <div className="font-extrabold mt-0.5">
                  {draft.sport} ({draft.variant}) · Depth: {draft.depth}
                </div>
              </div>
              <div>
                <div className="text-xs font-bold text-muted-foreground">Venue &amp; ground</div>
                <div className="font-extrabold mt-0.5">
                  {selectedVenueObj?.name || 'Venue selected'} ·{' '}
                  {selectedGroundObj?.name || 'Ground selected'}
                </div>
              </div>
              <div className="sm:col-span-2">
                <div className="text-xs font-bold text-muted-foreground">House rules</div>
                <div className="font-semibold mt-0.5">
                  {summarizeMatchRules(draft.config, draft.packId)}
                </div>
              </div>
              <div>
                <div className="text-xs font-bold text-muted-foreground">Teams</div>
                <div className="font-bold mt-0.5">
                  {draft.teams[0].name} ({draft.teams[0].shortName}) vs {draft.teams[1].name} (
                  {draft.teams[1].shortName})
                </div>
              </div>
              <div>
                <div className="text-xs font-bold text-muted-foreground">
                  Squad &amp; visibility
                </div>
                <div className="font-bold mt-0.5 inline-flex items-center gap-1.5">
                  <ShieldCheck className="h-4 w-4 text-primary" />
                  <span>
                    {draft.participants.length} players listed · Visibility: {draft.visibility}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Wizard Footer Controls */}
      <div className="flex items-center justify-between gap-3 pt-4 border-t border-border">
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
            href={`/owner/matches${querySuffix}`}
            className="inline-flex items-center gap-2 min-h-[48px] px-4 rounded-xl border border-border bg-card hover:bg-muted text-sm font-bold"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Matches</span>
          </Link>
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
  );
}
