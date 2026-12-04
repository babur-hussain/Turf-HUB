'use client';

import React, { useMemo } from 'react';
import { Minus, Plus, RotateCcw, Info, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';

export interface ConfigFieldSchema {
  type?: string;
  labelKey?: string;
  descriptionKey?: string;
  default?: unknown;
  minimum?: number;
  maximum?: number;
  min?: number;
  max?: number;
  step?: number;
  enum?: string[];
  enumLabels?: Record<string, string>;
  nullable?: boolean;
}

export interface JsonConfigSchema {
  type?: string;
  properties?: Record<string, ConfigFieldSchema>;
  required?: string[];
}

const KNOWN_FIELD_COPY: Record<string, { label: string; help?: string }> = {
  oversPerInnings: {
    label: 'Overs per innings',
    help: 'Box cricket matches typically run 6 to 10 overs.',
  },
  ballsPerOver: { label: 'Legal balls per over', help: 'Standard is 6 (some box leagues play 8).' },
  playersPerSide: { label: 'Players per side' },
  maxOversPerBowler: { label: 'Max overs per bowler', help: 'Leave off for unlimited overs.' },
  wideRuns: { label: 'Runs for a wide', help: 'Extra runs added when a wide is bowled.' },
  noBallRuns: { label: 'Runs for a no-ball' },
  freeHitOnNoBall: {
    label: 'Free hit on no-ball',
    help: 'Next legal delivery cannot dismiss the batter caught or bowled.',
  },
  wideCountsAsBallInLastOver: { label: 'Count wide as legal ball in final over' },
  boxMinusRunsOnWicket: {
    label: 'Minus runs on wicket (box cricket)',
    help: 'Deducts runs from the team total instead of ending a batter’s turn early.',
  },
  boxMinusPenaltyRuns: { label: 'Runs deducted per wicket' },
  lastManStanding: {
    label: 'Last man standing',
    help: 'Allows the final remaining batter to continue batting solo with a runner.',
  },
  retireAtRuns: { label: 'Mandatory retire score', help: 'Leave unset if batters do not retire.' },
  wicketPenaltyRuns: { label: 'Wicket penalty runs' },
  superOverEnabled: {
    label: 'Super Over on tie',
    help: 'Plays a 1-over decider when teams finish level.',
  },
  periods: { label: 'Periods / halves / quarters' },
  periodDurationMinutes: { label: 'Period duration (minutes)' },
  clockMode: { label: 'Game clock mode' },
  extraTimeEnabled: { label: 'Extra time on draw' },
  extraTimePeriods: { label: 'Extra time periods' },
  extraTimeDurationMinutes: { label: 'Extra time duration (minutes)' },
  penaltyShootoutEnabled: { label: 'Penalty shootout on draw' },
  rollingSubs: { label: 'Unlimited rolling substitutions' },
  maxSubstitutions: { label: 'Max substitutions (leave unset for unlimited)' },
  foulTrackingEnabled: { label: 'Track team fouls' },
  accumulatedFoulLimit: { label: 'Accumulated foul limit (Futsal penalty)' },
  format: { label: 'Match format' },
  bestOfSets: { label: 'Best of sets / games' },
  pointsToWinSet: { label: 'Points to win a set' },
  decidingSetPoints: { label: 'Deciding set target points' },
  winByTwo: { label: 'Must win by 2 points' },
  setCapPoints: { label: 'Golden-point cap', help: 'Hard point ceiling to end long deuces.' },
  scoringMode: { label: 'Point scoring mode' },
  rallyFreezeAtGamePoint: { label: 'Freeze rally points on game point' },
  intervalPoint: { label: 'Mid-game interval score' },
  serveBlockSize: { label: 'Serves per turn (Table Tennis)' },
  deuceServeBlockSize: { label: 'Serves per turn at deuce' },
  gamesPerSet: { label: 'Games per set' },
  deuceMode: { label: 'Deuce rule' },
  tiebreakAtGames: { label: 'Tiebreak triggers at games' },
  tiebreakPoints: { label: 'Set tiebreak target points' },
  finalSetMode: { label: 'Deciding set mode' },
  matchTiebreakPoints: { label: 'Match tiebreak target points' },
  timeoutsPerSet: { label: 'Timeouts per set' },
  trackRotation: { label: 'Track 6-player rotation' },
  maxSubsPerSet: { label: 'Max substitutions per set' },
  liberoEnabled: { label: 'Enable Libero specialist' },
  sideSwitchEveryPoints: { label: 'Side switch cadence (points)' },
  decidingSideSwitchEveryPoints: { label: 'Deciding set side switch cadence' },
  overtimeDurationMinutes: { label: 'Overtime duration (minutes)' },
  targetScore: { label: 'Target score (3x3 / Street)' },
  overtimeTargetDelta: { label: 'Overtime target lead' },
  teamFoulBonusThreshold: { label: 'Team foul bonus threshold' },
  teamFoulPenalty2BonusThreshold: { label: 'Penalty-2 foul threshold (3x3)' },
  personalFoulLimit: { label: 'Personal foul limit' },
  disqualifyingTechUnsportsmanlikeLimit: { label: 'Tech / unsportsmanlike ejection limit' },
  overtimeTeamFoulsCarryOver: { label: 'Carry team fouls into overtime' },
  playersOnMatMax: { label: 'Players on mat per team' },
  halves: { label: 'Number of halves' },
  halfDurationMinutes: { label: 'Half duration (minutes)' },
  emptyRaidLimit: { label: 'Do-or-die raid after empty raids' },
  emptyRaidCountResetOnHalf: { label: 'Reset empty-raid counter at halftime' },
  bonusLineEnabled: { label: 'Bonus line active' },
  bonusMinDefenders: { label: 'Min defenders on mat for bonus' },
  allOutBonusPoints: { label: 'Lona (All-Out) bonus points' },
  superTackleMinDefenders: { label: 'Max defenders for Super Tackle' },
  superTackleRevivalCount: { label: 'Defenders revived on Super Tackle' },
  bonusRevivesPlayer: { label: 'Bonus point revives out player' },
  superRaidThreshold: { label: 'Minimum points for Super Raid' },
  yellowCardSuspensionMinutes: { label: 'Yellow card suspension (minutes)' },
  yellowCardPauseDuringBreak: { label: 'Pause yellow suspension at halftime' },
  yellowCardForgivenOnAllOut: { label: 'Forgive yellow suspension on All-Out' },
  greenEscalatesToYellow: { label: 'Second green card becomes yellow' },
  timeoutsPerHalf: { label: 'Timeouts per half' },
  tieBreakMode: { label: 'Tiebreaker format' },
  allowDraw: { label: 'Allow drawn match result' },
  greenCardSuspensionMinutes: { label: 'Green card suspension (minutes)' },
  yellowCardDefaultMinutes: { label: 'Yellow card suspension (minutes)' },
  sportName: { label: 'Custom sport title' },
  structure: { label: 'Scoring structure' },
  periodsOrSets: { label: 'Periods or sets count' },
  targetScorePerSet: { label: 'Target score per set' },
  winRule: { label: 'Set winning rule' },
  tieRule: { label: 'Tiebreaker rule' },
  maxPointsPerEvent: { label: 'Max points allowed in single tap' },
};

function humanizeFieldKey(key: string): string {
  const mapped = KNOWN_FIELD_COPY[key];
  if (mapped) return mapped.label;
  return key
    .replace(/([A-Z])/g, ' $1')
    .replace(/_/g, ' ')
    .replace(/^./, c => c.toUpperCase())
    .trim();
}

function humanizeEnumOption(val: string): string {
  return val
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, c => c.toUpperCase());
}

export function summarizeMatchRules(config: Record<string, unknown>, packId?: string): string {
  const parts: string[] = [];
  if (typeof config.sportName === 'string' && config.sportName.trim()) {
    parts.push(config.sportName.trim());
  }
  if (typeof config.format === 'string') {
    parts.push(humanizeEnumOption(config.format));
  }
  if (typeof config.oversPerInnings === 'number') {
    parts.push(`${config.oversPerInnings} overs`);
  }
  if (typeof config.ballsPerOver === 'number') {
    parts.push(`${config.ballsPerOver} balls/over`);
  }
  if (typeof config.bestOfSets === 'number' && typeof config.pointsToWinSet === 'number') {
    parts.push(`Best of ${config.bestOfSets} · to ${config.pointsToWinSet}`);
  } else if (
    typeof config.periods === 'number' &&
    typeof config.periodDurationMinutes === 'number'
  ) {
    parts.push(`${config.periods} × ${config.periodDurationMinutes} min`);
  } else if (typeof config.halves === 'number' && typeof config.halfDurationMinutes === 'number') {
    parts.push(`${config.halves} halves × ${config.halfDurationMinutes} min`);
  } else if (typeof config.periodsOrSets === 'number') {
    parts.push(`${config.periodsOrSets} ${String(config.structure || 'periods').toLowerCase()}`);
  }
  if (typeof config.playersPerSide === 'number') {
    parts.push(`${config.playersPerSide} players/side`);
  } else if (typeof config.playersOnMatMax === 'number') {
    parts.push(`${config.playersOnMatMax} on mat`);
  }
  if (config.freeHitOnNoBall === true) parts.push('Free hit on no-ball');
  if (config.lastManStanding === true) parts.push('Last man standing');
  if (config.boxMinusRunsOnWicket === true) parts.push('Box minus-runs');
  if (config.rollingSubs === true) parts.push('Rolling subs');
  if (config.liberoEnabled === true) parts.push('Libero active');
  if (config.bonusLineEnabled === true) parts.push('Bonus line');
  if (parts.length === 0 && packId) return `Default ${packId.toLowerCase()} house rules`;
  return parts.join(' · ');
}

interface SchemaConfigFormProps {
  jsonSchema: JsonConfigSchema;
  config: Record<string, unknown>;
  fieldErrors?: Record<string, string>;
  onChange: (nextConfig: Record<string, unknown>) => void;
  onResetDefaults?: () => void;
  packLabel?: string;
}

export function SchemaConfigForm({
  jsonSchema,
  config,
  fieldErrors = {},
  onChange,
  onResetDefaults,
  packLabel,
}: SchemaConfigFormProps) {
  const entries = useMemo(() => Object.entries(jsonSchema?.properties || {}), [jsonSchema]);

  const numericEntries = entries.filter(
    ([k, spec]) =>
      k !== 'sportKind' &&
      k !== 'pointTypes' &&
      (spec.type === 'integer' ||
        spec.type === 'number' ||
        (spec.type === 'unknown' && typeof spec.default === 'number')),
  );
  const numberArrayEntries = entries.filter(
    ([k, spec]) =>
      k !== 'sportKind' &&
      k !== 'pointTypes' &&
      spec.type === 'unknown' &&
      Array.isArray(spec.default) &&
      typeof spec.default[0] === 'number',
  );
  const enumOrTextEntries = entries.filter(
    ([k, spec]) =>
      k !== 'sportKind' &&
      (spec.type === 'string' || Array.isArray(spec.enum)) &&
      spec.type !== 'boolean',
  );
  const booleanEntries = entries.filter(
    ([k, spec]) => k !== 'sportKind' && spec.type === 'boolean',
  );
  const pointTypesProp = entries.find(([k]) => k === 'pointTypes');

  const setField = (key: string, val: unknown) => {
    onChange({ ...config, [key]: val });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base sm:text-lg font-extrabold">Match rules &amp; house switches</h3>
          {packLabel && (
            <p className="text-xs text-muted-foreground">
              Generated directly from frozen {packLabel} pack schema
            </p>
          )}
        </div>
        {onResetDefaults && (
          <Button
            type="button"
            variant="outline"
            onClick={onResetDefaults}
            className="min-h-[44px] px-3.5 rounded-xl font-semibold gap-1.5 text-xs sm:text-sm"
          >
            <RotateCcw className="h-4 w-4" />
            <span>Reset defaults</span>
          </Button>
        )}
      </div>

      {/* Plain-language Rules Summary */}
      <div className="rounded-xl border border-primary/30 bg-primary/10 px-4 py-3 flex items-start gap-2.5 text-xs sm:text-sm font-semibold">
        <Info className="h-4 w-4 text-primary shrink-0 mt-0.5" />
        <div>
          <span className="font-extrabold mr-1.5">Rules summary:</span>
          <span>{summarizeMatchRules(config, packLabel)}</span>
        </div>
      </div>

      {/* Numeric / Integer Steppers */}
      {numericEntries.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {numericEntries.map(([key, spec]) => {
            const label = humanizeFieldKey(key);
            const help = KNOWN_FIELD_COPY[key]?.help;
            const min =
              typeof spec.minimum === 'number'
                ? spec.minimum
                : typeof spec.min === 'number'
                  ? spec.min
                  : 0;
            const max =
              typeof spec.maximum === 'number'
                ? spec.maximum
                : typeof spec.max === 'number'
                  ? spec.max
                  : 999;
            const step = typeof spec.step === 'number' ? spec.step : 1;
            const rawVal = config[key];
            const isNullable = Boolean(spec.nullable);
            const isSet = typeof rawVal === 'number' && !Number.isNaN(rawVal);
            const currentNum = isSet
              ? (rawVal as number)
              : typeof spec.default === 'number'
                ? spec.default
                : min;
            const errorMsg = fieldErrors[key];

            return (
              <div
                key={key}
                data-schema-field={key}
                className="rounded-xl border border-border bg-card p-3.5 flex flex-col justify-between gap-2.5"
              >
                <div className="space-y-1">
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-sm font-bold leading-snug">{label}</span>
                    {isNullable && (
                      <button
                        type="button"
                        onClick={() => setField(key, isSet ? null : currentNum)}
                        className="text-[11px] font-bold px-2 py-0.5 rounded-md border border-border hover:bg-muted"
                      >
                        {isSet ? 'Set' : 'Off'}
                      </button>
                    )}
                  </div>
                  {help && <p className="text-xs text-muted-foreground leading-snug">{help}</p>}
                </div>

                {(!isNullable || isSet) && (
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      aria-label={`Decrease ${label}`}
                      onClick={() => setField(key, Math.max(min, currentNum - step))}
                      className="min-h-[44px] min-w-[44px] rounded-xl border border-border bg-background hover:bg-muted inline-flex items-center justify-center font-bold"
                    >
                      <Minus className="h-4 w-4" />
                    </button>
                    <input
                      type="number"
                      aria-label={label}
                      min={min}
                      max={max}
                      step={step}
                      value={currentNum}
                      onChange={e => {
                        const parsed = Number(e.target.value);
                        if (!Number.isNaN(parsed)) setField(key, parsed);
                      }}
                      className="scoring-tabular w-20 text-center text-xl font-black bg-transparent focus:outline-none focus:ring-2 focus:ring-primary rounded-lg py-1"
                    />
                    <button
                      type="button"
                      aria-label={`Increase ${label}`}
                      onClick={() => setField(key, Math.min(max, currentNum + step))}
                      className="min-h-[44px] min-w-[44px] rounded-xl border border-border bg-background hover:bg-muted inline-flex items-center justify-center font-bold"
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                  </div>
                )}

                {errorMsg && <p className="text-xs font-semibold text-destructive">{errorMsg}</p>}
              </div>
            );
          })}
        </div>
      )}

      {/* Enum Pills & Text Fields */}
      {enumOrTextEntries.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {enumOrTextEntries.map(([key, spec]) => {
            const label = humanizeFieldKey(key);
            const help = KNOWN_FIELD_COPY[key]?.help;
            const errorMsg = fieldErrors[key];

            if (Array.isArray(spec.enum) && spec.enum.length > 0) {
              const current = String(config[key] ?? spec.default ?? spec.enum[0]);
              return (
                <div
                  key={key}
                  data-schema-field={key}
                  className="rounded-xl border border-border bg-card p-3.5 space-y-2"
                >
                  <div>
                    <div className="text-sm font-bold">{label}</div>
                    {help && <p className="text-xs text-muted-foreground">{help}</p>}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {spec.enum.map(opt => {
                      const active = current === opt;
                      return (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => setField(key, opt)}
                          className={`min-h-[44px] px-3 rounded-xl text-xs sm:text-sm font-bold border transition-colors ${
                            active
                              ? 'border-primary bg-primary text-primary-foreground'
                              : 'border-border bg-background hover:bg-muted'
                          }`}
                        >
                          {humanizeEnumOption(opt)}
                        </button>
                      );
                    })}
                  </div>
                  {errorMsg && <p className="text-xs font-semibold text-destructive">{errorMsg}</p>}
                </div>
              );
            }

            return (
              <div
                key={key}
                data-schema-field={key}
                className="rounded-xl border border-border bg-card p-3.5 space-y-1.5"
              >
                <label className="block text-sm font-bold" htmlFor={`cfg-${key}`}>
                  {label}
                </label>
                {help && <p className="text-xs text-muted-foreground">{help}</p>}
                <Input
                  id={`cfg-${key}`}
                  value={String(config[key] ?? spec.default ?? '')}
                  onChange={e => setField(key, e.target.value)}
                  className="min-h-[44px]"
                />
                {errorMsg && <p className="text-xs font-semibold text-destructive">{errorMsg}</p>}
              </div>
            );
          })}
        </div>
      )}

      {/* Numeric Array Options (e.g. Basketball pointValues) */}
      {numberArrayEntries.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {numberArrayEntries.map(([key, spec]) => {
            const label = humanizeFieldKey(key);
            const defaults = (spec.default as number[]) || [1, 2, 3];
            const activeArr = Array.isArray(config[key]) ? (config[key] as number[]) : defaults;
            return (
              <div
                key={key}
                data-schema-field={key}
                className="rounded-xl border border-border bg-card p-3.5 space-y-2"
              >
                <div className="text-sm font-bold">{label}</div>
                <div className="flex flex-wrap gap-2">
                  {defaults.map(val => {
                    const included = activeArr.includes(val);
                    return (
                      <button
                        key={val}
                        type="button"
                        onClick={() => {
                          const next = included
                            ? activeArr.filter(v => v !== val)
                            : [...activeArr, val].sort((a, b) => a - b);
                          if (next.length >= 2) setField(key, next);
                        }}
                        className={`min-h-[44px] px-3.5 rounded-xl border text-xs sm:text-sm font-bold scoring-tabular ${
                          included
                            ? 'border-primary bg-primary text-primary-foreground'
                            : 'border-border bg-background hover:bg-muted'
                        }`}
                      >
                        +{val} pts
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Custom Point Types Editor when present in CUSTOM_POINTS */}
      {pointTypesProp && Array.isArray(config.pointTypes) && (
        <div
          data-schema-field="pointTypes"
          className="rounded-xl border border-border bg-card p-4 space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <h4 className="text-sm font-extrabold">Point buttons</h4>
              <p className="text-xs text-muted-foreground">
                Each entry creates a tap button on the custom scoring pad.
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                const existing = config.pointTypes as Array<{
                  id: string;
                  label: string;
                  value: number;
                }>;
                setField('pointTypes', [
                  ...existing,
                  {
                    id: `pt_${existing.length + 1}`,
                    label: `Point ${existing.length + 1}`,
                    value: 1,
                  },
                ]);
              }}
              className="min-h-[44px] px-3 rounded-xl text-xs font-bold gap-1"
            >
              <Plus className="h-4 w-4" />
              <span>Add point type</span>
            </Button>
          </div>
          <div className="space-y-2">
            {(config.pointTypes as Array<{ id: string; label: string; value: number }>).map(
              (pt, idx, list) => (
                <div key={pt.id + idx} className="flex flex-wrap items-center gap-2">
                  <Input
                    value={pt.label}
                    aria-label={`Point label ${idx + 1}`}
                    onChange={e => {
                      const next = [...list];
                      next[idx] = { ...pt, label: e.target.value };
                      setField('pointTypes', next);
                    }}
                    className="flex-1 min-w-[140px] min-h-[44px]"
                  />
                  <Input
                    type="number"
                    min={1}
                    max={50}
                    aria-label={`Point value ${idx + 1}`}
                    value={pt.value}
                    onChange={e => {
                      const next = [...list];
                      next[idx] = { ...pt, value: Math.max(1, Number(e.target.value) || 1) };
                      setField('pointTypes', next);
                    }}
                    className="w-24 min-h-[44px] scoring-tabular"
                  />
                  {list.length > 1 && (
                    <button
                      type="button"
                      aria-label={`Remove ${pt.label}`}
                      onClick={() => {
                        const next = list.filter((_, i) => i !== idx);
                        setField('pointTypes', next);
                      }}
                      className="min-h-[44px] min-w-[44px] rounded-xl border border-border hover:bg-destructive/10 text-destructive inline-flex items-center justify-center"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              ),
            )}
          </div>
        </div>
      )}

      {/* House Rule Switches (Booleans) */}
      {booleanEntries.length > 0 && (
        <div className="rounded-xl border border-border bg-card divide-y divide-border">
          {booleanEntries.map(([key, spec]) => {
            const label = humanizeFieldKey(key);
            const help = KNOWN_FIELD_COPY[key]?.help;
            const checked = Boolean(config[key] ?? spec.default ?? false);
            return (
              <div
                key={key}
                data-schema-field={key}
                className="p-3.5 sm:p-4 flex items-center justify-between gap-4"
              >
                <div className="min-w-0">
                  <div className="text-sm font-bold">{label}</div>
                  {help && <p className="text-xs text-muted-foreground">{help}</p>}
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={checked}
                  aria-label={label}
                  onClick={() => setField(key, !checked)}
                  className={`relative inline-flex h-8 w-14 min-h-[44px] items-center rounded-full px-1 transition-colors shrink-0 ${
                    checked ? 'bg-primary' : 'bg-muted border border-border'
                  }`}
                >
                  <span
                    className={`inline-block h-6 w-6 rounded-full bg-white shadow transition-transform ${
                      checked ? 'translate-x-6' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
