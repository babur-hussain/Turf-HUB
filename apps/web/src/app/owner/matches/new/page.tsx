'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Check, Info, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Switch } from '@/components/ui/Switch';
import {
  ScoringConsoleToolbar,
  useDesignGatePreferences,
} from '@/components/scoring/ScoringConsoleToolbar';
import { formatGateMessage } from '@/components/scoring/design-gate-i18n';

type DepthChoice = 'QUICK' | 'STANDARD' | 'DETAILED';

export default function NewMatchDepthAndRulesGatePage() {
  const { scoringTheme, setScoringTheme, lang, setLang } = useDesignGatePreferences();

  const [depth, setDepth] = useState<DepthChoice>('QUICK');
  const [oversPerInnings, setOversPerInnings] = useState<number>(8);
  const [ballsPerOver, setBallsPerOver] = useState<number>(6);
  const [playersPerSide, setPlayersPerSide] = useState<number>(8);
  const [freeHitOnNoBall, setFreeHitOnNoBall] = useState<boolean>(true);
  const [boxMinusRuns, setBoxMinusRuns] = useState<boolean>(false);
  const [lastManStanding, setLastManStanding] = useState<boolean>(true);

  const resetDefaults = () => {
    setDepth('QUICK');
    setOversPerInnings(8);
    setBallsPerOver(6);
    setPlayersPerSide(8);
    setFreeHitOnNoBall(true);
    setBoxMinusRuns(false);
    setLastManStanding(true);
  };

  const rulesSummary = useMemo(() => {
    if (lang === 'hi') {
      const fh = freeHitOnNoBall ? 'नो-बॉल पर फ्री हिट' : 'फ्री हिट बंद';
      const lms = lastManStanding ? 'लास्ट मैन स्टैंडिंग' : 'अंतिम विकेट पर ऑल-आउट';
      const minus = boxMinusRuns ? ' · विकेट पर -5 रन' : '';
      return `${oversPerInnings} ओवर · ${ballsPerOver} गेंद/ओवर · ${playersPerSide} खिलाड़ी · ${fh} · ${lms}${minus}`;
    }
    const fh = freeHitOnNoBall ? 'Free hit on no-ball' : 'No free hit';
    const lms = lastManStanding ? 'Last man standing' : 'All out on final wicket';
    const minus = boxMinusRuns ? ' · -5 runs on wicket' : '';
    return `${oversPerInnings} overs · ${ballsPerOver} balls/over · ${playersPerSide} players · ${fh} · ${lms}${minus}`;
  }, [
    lang,
    oversPerInnings,
    ballsPerOver,
    playersPerSide,
    freeHitOnNoBall,
    boxMinusRuns,
    lastManStanding,
  ]);

  const steps = [
    { key: 'stepSport', done: true, active: false },
    { key: 'stepDepthRules', done: false, active: true },
    { key: 'stepTeams', done: false, active: false },
    { key: 'stepSquad', done: false, active: false },
    { key: 'stepVisibility', done: false, active: false },
    { key: 'stepReview', done: false, active: false },
  ] as const;

  const querySuffix = `?theme=${scoringTheme}&lang=${lang}`;

  return (
    <div
      data-scoring-console=""
      data-scoring-theme={scoringTheme}
      lang={lang}
      className="min-h-full rounded-2xl bg-background text-foreground p-3 sm:p-5 space-y-6 border border-border max-w-4xl mx-auto"
    >
      <ScoringConsoleToolbar
        scoringTheme={scoringTheme}
        onScoringThemeChange={setScoringTheme}
        lang={lang}
        onLangChange={setLang}
        backHref={`/owner/matches${querySuffix}`}
        showLeaseStatus={false}
      />

      {/* Stepper Header */}
      <div className="space-y-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
            {formatGateMessage(lang, 'wizardTitle')}
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            {formatGateMessage(lang, 'wizardSubtitle')}
          </p>
        </div>

        <nav aria-label="Setup steps" className="flex flex-wrap items-center gap-2 pt-1">
          {steps.map((s, idx) => (
            <div
              key={s.key}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border ${
                s.active
                  ? 'bg-primary text-primary-foreground border-primary'
                  : s.done
                    ? 'bg-primary/10 text-primary border-primary/30'
                    : 'bg-card text-muted-foreground border-border'
              }`}
            >
              {s.done ? (
                <Check className="h-3.5 w-3.5" />
              ) : (
                <span className="scoring-tabular">{idx + 1}.</span>
              )}
              <span>{formatGateMessage(lang, s.key)}</span>
            </div>
          ))}
        </nav>
      </div>

      {/* Section 1: Scoring Depth */}
      <section aria-labelledby="depth-heading" className="space-y-3">
        <div>
          <h2 id="depth-heading" className="text-lg font-extrabold">
            {formatGateMessage(lang, 'depthSectionTitle')}
          </h2>
          <p className="text-xs sm:text-sm text-muted-foreground">
            {formatGateMessage(lang, 'depthSectionHelp')}
          </p>
        </div>

        <div
          className="grid grid-cols-1 md:grid-cols-3 gap-3"
          role="radiogroup"
          aria-label={formatGateMessage(lang, 'depthSectionTitle')}
        >
          {(
            [
              { id: 'QUICK', titleKey: 'depthQuick', descKey: 'depthQuickDesc' },
              { id: 'STANDARD', titleKey: 'depthStandard', descKey: 'depthStandardDesc' },
              { id: 'DETAILED', titleKey: 'depthDetailed', descKey: 'depthDetailedDesc' },
            ] as const
          ).map(opt => {
            const selected = depth === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => setDepth(opt.id)}
                className={`text-left rounded-2xl border p-4 min-h-[104px] transition-colors flex flex-col justify-between gap-2 ${
                  selected
                    ? 'border-primary bg-primary/10 ring-2 ring-primary'
                    : 'border-border bg-card hover:bg-muted/60'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-base font-extrabold">
                    {formatGateMessage(lang, opt.titleKey)}
                  </span>
                  <span
                    className={`h-5 w-5 rounded-full border-2 flex items-center justify-center ${
                      selected
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-border'
                    }`}
                  >
                    {selected && <Check className="h-3 w-3" />}
                  </span>
                </div>
                <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
                  {formatGateMessage(lang, opt.descKey)}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Section 2: Pack Config Schema Form */}
      <section aria-labelledby="rules-heading" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 id="rules-heading" className="text-lg font-extrabold">
              {formatGateMessage(lang, 'rulesSectionTitle')}
            </h2>
            <p className="text-xs text-muted-foreground">
              {formatGateMessage(lang, 'rulesSchemaNote')}
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            onClick={resetDefaults}
            className="min-h-[44px] px-3 rounded-xl text-xs font-bold gap-1.5"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>{formatGateMessage(lang, 'resetDefaults')}</span>
          </Button>
        </div>

        {/* Plain-Language Live Rules Summary Pill */}
        <div
          data-scoring-card=""
          className="rounded-xl border border-primary/40 bg-primary/10 p-3.5 flex items-start gap-2.5"
        >
          <Info className="h-4 w-4 text-primary shrink-0 mt-0.5" />
          <div className="text-sm font-bold scoring-tabular">
            <span className="text-muted-foreground mr-1.5">
              {formatGateMessage(lang, 'rulesSummaryLabel')}:
            </span>
            <span>{rulesSummary}</span>
          </div>
        </div>

        {/* Numeric Rules Group */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {[
            {
              id: 'overs',
              label: formatGateMessage(lang, 'oversLabel'),
              help: formatGateMessage(lang, 'oversHelp'),
              value: oversPerInnings,
              min: 2,
              max: 50,
              onChange: setOversPerInnings,
            },
            {
              id: 'balls',
              label: formatGateMessage(lang, 'ballsPerOverLabel'),
              value: ballsPerOver,
              min: 4,
              max: 8,
              onChange: setBallsPerOver,
            },
            {
              id: 'players',
              label: formatGateMessage(lang, 'playersPerSideLabel'),
              value: playersPerSide,
              min: 3,
              max: 11,
              onChange: setPlayersPerSide,
            },
          ].map(field => (
            <div
              key={field.id}
              data-scoring-card=""
              className="rounded-xl border border-border bg-card p-4 space-y-3"
            >
              <div>
                <div className="text-sm font-bold">{field.label}</div>
                {field.help && <p className="text-xs text-muted-foreground mt-0.5">{field.help}</p>}
              </div>
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  aria-label={`Decrease ${field.label}`}
                  onClick={() => field.onChange(Math.max(field.min, field.value - 1))}
                  className="min-h-[44px] min-w-[44px] rounded-xl border border-border bg-muted font-extrabold text-lg hover:bg-muted/80"
                >
                  −
                </button>
                <span className="scoring-tabular text-2xl font-black">{field.value}</span>
                <button
                  type="button"
                  aria-label={`Increase ${field.label}`}
                  onClick={() => field.onChange(Math.min(field.max, field.value + 1))}
                  className="min-h-[44px] min-w-[44px] rounded-xl border border-border bg-muted font-extrabold text-lg hover:bg-muted/80"
                >
                  +
                </button>
              </div>
            </div>
          ))}
        </div>

        {/* House Rule Toggles */}
        <div
          data-scoring-card=""
          className="rounded-2xl border border-border bg-card divide-y divide-border"
        >
          {[
            {
              id: 'freehit',
              label: formatGateMessage(lang, 'freeHitLabel'),
              help: formatGateMessage(lang, 'freeHitHelp'),
              checked: freeHitOnNoBall,
              onChange: setFreeHitOnNoBall,
            },
            {
              id: 'boxminus',
              label: formatGateMessage(lang, 'boxMinusLabel'),
              help: formatGateMessage(lang, 'boxMinusHelp'),
              checked: boxMinusRuns,
              onChange: setBoxMinusRuns,
            },
            {
              id: 'lastman',
              label: formatGateMessage(lang, 'lastManLabel'),
              help: formatGateMessage(lang, 'lastManHelp'),
              checked: lastManStanding,
              onChange: setLastManStanding,
            },
          ].map(sw => (
            <div key={sw.id} className="p-4 flex items-center justify-between gap-4">
              <div className="space-y-0.5">
                <label htmlFor={sw.id} className="text-sm font-bold block cursor-pointer">
                  {sw.label}
                </label>
                <p className="text-xs text-muted-foreground">{sw.help}</p>
              </div>
              <Switch id={sw.id} checked={sw.checked} onCheckedChange={sw.onChange} />
            </div>
          ))}
        </div>
      </section>

      {/* Footer Navigation */}
      <div className="flex items-center justify-between gap-3 pt-2 border-t border-border">
        <Link href={`/owner/matches${querySuffix}`}>
          <Button variant="outline" className="min-h-[44px] px-5 rounded-xl font-bold">
            {formatGateMessage(lang, 'backBtn')}
          </Button>
        </Link>
        <Link href={`/owner/matches/demo-cricket${querySuffix}`}>
          <Button className="min-h-[56px] px-6 rounded-xl text-sm sm:text-base font-extrabold gap-2">
            <span>{formatGateMessage(lang, 'continueTeamsBtn')}</span>
            <ArrowRight className="h-4 w-4" />
          </Button>
        </Link>
      </div>
    </div>
  );
}
