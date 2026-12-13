'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Search, MapPin, Clock, Navigation, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { SportIcon } from '@/components/common/SportIcon';
import { useCity } from '@/lib/location/city-context';

import { ALL_SPORTS_META } from '@turfhub/shared';

const SPORTS = ALL_SPORTS_META.map(s => ({ id: s.id, label: s.labels.en }));

const TIME_WINDOWS = [
  { id: 'ALL', label: 'Anytime' },
  { id: 'MORNING', label: 'Morning (6am - 12pm)' },
  { id: 'AFTERNOON', label: 'Afternoon (12pm - 4pm)' },
  { id: 'EVENING', label: 'Evening (4pm - 8pm)' },
  { id: 'NIGHT', label: 'Night (8pm - 12am)' },
];

export function HeroSearch() {
  const router = useRouter();
  const { selectedCity, openCityPicker, autoDetectCity, isDetecting } = useCity();
  const [sport, setSport] = useState('');
  const [dateOption, setDateOption] = useState<'today' | 'tomorrow' | 'weekend' | 'custom'>(
    'today',
  );
  const [timeWindow, setTimeWindow] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  const formatIstDate = (d: Date) =>
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(d);

  const getDateValue = () => {
    const today = new Date();
    if (dateOption === 'today') {
      return formatIstDate(today);
    } else if (dateOption === 'tomorrow') {
      const tomorrow = new Date(today.getTime() + 24 * 60 * 60 * 1000);
      return formatIstDate(tomorrow);
    } else if (dateOption === 'weekend') {
      const istParts = new Intl.DateTimeFormat('en-US', {
        timeZone: 'Asia/Kolkata',
        weekday: 'short',
      }).format(today);
      const dayIdx = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(istParts);
      const diff = dayIdx <= 0 ? 0 : 6 - dayIdx;
      const weekend = new Date(today.getTime() + diff * 24 * 60 * 60 * 1000);
      return formatIstDate(weekend);
    }
    return '';
  };

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const params = new URLSearchParams();
    if (selectedCity) params.set('city', selectedCity);
    if (sport) params.set('sport', sport);
    const dateVal = getDateValue();
    if (dateVal) params.set('date', dateVal);
    if (timeWindow && timeWindow !== 'ALL') params.set('timeWindow', timeWindow);
    if (searchQuery.trim()) params.set('q', searchQuery.trim());

    router.push(`/venues?${params.toString()}`);
  };

  return (
    <div className="w-full max-w-4xl mx-auto bg-white/95 dark:bg-card/95 backdrop-blur-md rounded-2xl shadow-xl border border-border p-4 sm:p-6">
      <form onSubmit={handleSearch} className="space-y-4">
        {/* City and Sport Selection */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-4">
          <div className="relative">
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider block">
                City
              </label>
              <button
                type="button"
                onClick={() => autoDetectCity(true, true)}
                disabled={isDetecting}
                className="text-[11px] font-semibold text-primary hover:underline flex items-center gap-1 cursor-pointer"
                title="Auto-detect location using GPS or IP"
              >
                {isDetecting ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <Navigation className="w-3 h-3" />
                )}
                <span>Auto-Detect</span>
              </button>
            </div>
            <div className="relative flex items-center">
              <button
                type="button"
                onClick={openCityPicker}
                className="w-full pl-9 pr-4 py-2.5 bg-muted/40 hover:bg-muted/60 rounded-xl border border-input text-sm font-semibold text-left text-foreground flex items-center justify-between transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-primary shrink-0" />
                  <span className="truncate">{selectedCity}</span>
                </div>
                <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-primary/10 text-primary shrink-0">
                  Change
                </span>
              </button>
            </div>
          </div>

          <div className="relative">
            <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1 block">
              Search by Turf or Area
            </label>
            <div className="relative flex items-center">
              <Search className="absolute left-3 w-4 h-4 text-muted-foreground pointer-events-none" />
              <input
                type="text"
                placeholder="e.g. HSR Layout, Smash Turf..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-2.5 bg-muted/40 rounded-xl border border-input text-sm font-medium placeholder:text-muted-foreground/60 focus:ring-2 focus:ring-primary focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* Sport Quick Selector Chips */}
        <div>
          <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2 block">
            Select Sport
          </label>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setSport('')}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                sport === ''
                  ? 'bg-primary text-primary-foreground shadow-sm'
                  : 'bg-muted/60 text-muted-foreground hover:bg-muted'
              }`}
            >
              All Sports
            </button>
            {SPORTS.map(s => (
              <button
                key={s.id}
                type="button"
                onClick={() => setSport(s.id === sport ? '' : s.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                  sport === s.id
                    ? 'bg-primary text-primary-foreground shadow-sm'
                    : 'bg-muted/60 text-muted-foreground hover:bg-muted'
                }`}
              >
                <SportIcon sport={s.id} className="w-3.5 h-3.5" />
                <span>{s.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Date & Time Preferences */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4 pt-1">
          <div>
            <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1.5 block">
              When
            </label>
            <div className="grid grid-cols-3 gap-1.5">
              {(['today', 'tomorrow', 'weekend'] as const).map(opt => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setDateOption(opt)}
                  className={`py-2 px-2 text-center rounded-lg text-xs font-medium capitalize border transition-all ${
                    dateOption === opt
                      ? 'border-primary bg-primary/10 text-primary font-semibold'
                      : 'border-input bg-muted/30 text-muted-foreground hover:bg-muted'
                  }`}
                >
                  {opt}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1.5 block">
              Time Preference
            </label>
            <div className="relative flex items-center">
              <Clock className="absolute left-3 w-4 h-4 text-muted-foreground pointer-events-none" />
              <select
                value={timeWindow}
                onChange={e => setTimeWindow(e.target.value)}
                className="w-full pl-9 pr-8 py-2 bg-muted/40 rounded-xl border border-input text-xs font-medium focus:ring-2 focus:ring-primary focus:outline-none appearance-none cursor-pointer"
              >
                {TIME_WINDOWS.map(w => (
                  <option key={w.id} value={w.id}>
                    {w.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Search CTA */}
        <div className="pt-2">
          <Button type="submit" size="lg" className="w-full py-3 text-base font-semibold shadow-md">
            <Search className="w-4 h-4 mr-2" />
            Find Available Turfs
          </Button>
        </div>
      </form>
    </div>
  );
}
