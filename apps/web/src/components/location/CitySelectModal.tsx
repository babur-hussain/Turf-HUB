'use client';

import React, { useState, useEffect, useRef, useTransition } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/Dialog';
import { Input } from '@/components/ui/Input';
import { Button } from '@/components/ui/Button';
import { Search, MapPin, Navigation, Loader2, Check, Building2, X, Flame } from 'lucide-react';
import { useCity } from '@/lib/location/city-context';
import { searchLiveCities, CitySuggestion } from '@/lib/location/city-service';

export function CitySelectModal() {
  const {
    selectedCity,
    isPickerOpen,
    closeCityPicker,
    setCity,
    autoDetectCity,
    isDetecting,
    liveCities,
  } = useCity();

  const [searchQuery, setSearchQuery] = useState('');
  const [results, setResults] = useState<CitySuggestion[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [, startTransition] = useTransition();

  const prevIsOpen = useRef(isPickerOpen);

  // Initialize/reset results only when modal opens
  useEffect(() => {
    if (isPickerOpen && !prevIsOpen.current) {
      setSearchQuery('');
      searchLiveCities('', liveCities).then(res => setResults(res));
    }
    prevIsOpen.current = isPickerOpen;
  }, [isPickerOpen, liveCities]);

  // Live debounced search with AbortController
  useEffect(() => {
    if (!isPickerOpen) return;

    const trimmed = searchQuery.trim();
    if (!trimmed) {
      searchLiveCities('', liveCities).then(res => setResults(res));
      setIsSearching(false);
      return;
    }

    const controller = new AbortController();
    setIsSearching(true);

    const timer = setTimeout(async () => {
      try {
        const hits = await searchLiveCities(trimmed, liveCities, controller.signal);
        startTransition(() => {
          setResults(hits);
        });
      } catch {
        // ignore aborted
      } finally {
        setIsSearching(false);
      }
    }, 150);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [searchQuery, isPickerOpen, liveCities]);

  const handleSelectCity = (city: string, state?: string) => {
    setCity(city, state);
    closeCityPicker();
  };

  const handleAutoDetect = async () => {
    const city = await autoDetectCity(true, true);
    if (city) {
      closeCityPicker();
    }
  };

  return (
    <Dialog open={isPickerOpen} onOpenChange={open => !open && closeCityPicker()}>
      <DialogContent className="sm:max-w-md p-0 overflow-hidden rounded-3xl gap-0 border-border bg-card">
        {/* Header */}
        <DialogHeader className="p-5 pb-3 border-b border-border">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
              <MapPin className="w-4 h-4" />
            </div>
            <div>
              <DialogTitle className="text-base font-bold text-foreground">
                Select Your City
              </DialogTitle>
              <p className="text-xs text-muted-foreground mt-0.5">
                Auto-detect location or search any city across India
              </p>
            </div>
          </div>
        </DialogHeader>

        {/* Search Input Bar */}
        <div className="p-4 border-b border-border bg-muted/20">
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3.5 top-3.5 text-muted-foreground pointer-events-none" />
            <Input
              autoFocus
              placeholder="Search city (e.g. Nagpur, Betul, Indore, Mumbai)..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="pl-9 pr-9 text-xs h-11 rounded-xl bg-background border-input focus-visible:ring-primary"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-3 top-3.5 text-muted-foreground hover:text-foreground cursor-pointer"
                title="Clear search"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Quick GPS Auto-Detect Button */}
        <div className="p-3 border-b border-border bg-background">
          <Button
            type="button"
            variant="outline"
            onClick={handleAutoDetect}
            disabled={isDetecting}
            className="w-full justify-between h-11 text-xs font-semibold rounded-xl border-dashed border-primary/40 hover:bg-primary/5 text-primary cursor-pointer"
          >
            <div className="flex items-center gap-2">
              {isDetecting ? (
                <Loader2 className="w-4 h-4 animate-spin text-primary" />
              ) : (
                <Navigation className="w-4 h-4 text-primary" />
              )}
              <span>
                {isDetecting ? 'Detecting your location...' : 'Use Current Location (GPS / IP)'}
              </span>
            </div>
            <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-md bg-primary/10 text-primary">
              Auto-Detect
            </span>
          </Button>
        </div>

        {/* City Results Container */}
        <div className="max-h-72 overflow-y-auto p-3 space-y-1">
          {/* Active Arena Locations Header */}
          {!searchQuery && liveCities.length > 0 && (
            <div className="px-2 py-1 text-[11px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
              <Flame className="w-3.5 h-3.5 text-emerald-500" />
              <span>Cities with Live Turfs</span>
            </div>
          )}

          {isSearching ? (
            <div className="py-8 text-center text-xs text-muted-foreground space-y-2">
              <Loader2 className="w-5 h-5 animate-spin mx-auto text-primary" />
              <p>Searching cities across India...</p>
            </div>
          ) : results.length === 0 ? (
            <div className="py-8 text-center text-xs text-muted-foreground">
              No matching cities found. Try searching another town name.
            </div>
          ) : (
            results.map((item, idx) => {
              const isSelected = selectedCity.toLowerCase() === item.city.toLowerCase();
              return (
                <button
                  key={`${item.city}-${idx}`}
                  type="button"
                  onClick={() => handleSelectCity(item.city, item.state)}
                  className={`w-full p-2.5 rounded-xl text-left text-xs transition-all flex items-center justify-between cursor-pointer ${
                    isSelected
                      ? 'bg-primary/10 border border-primary/30 text-foreground font-bold'
                      : 'hover:bg-muted text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                        item.isLive
                          ? 'bg-emerald-500/10 text-emerald-600'
                          : 'bg-muted text-muted-foreground'
                      }`}
                    >
                      {item.isLive ? (
                        <Flame className="w-3.5 h-3.5" />
                      ) : (
                        <Building2 className="w-3.5 h-3.5" />
                      )}
                    </div>
                    <div className="truncate">
                      <div className="font-semibold text-foreground truncate flex items-center gap-1.5">
                        <span>{item.city}</span>
                        {item.isLive && (
                          <span className="text-[9px] px-1.5 py-0.2 rounded bg-emerald-500/10 text-emerald-600 font-bold uppercase tracking-wider">
                            Active
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-muted-foreground truncate">
                        {item.state ? `${item.state}, ` : ''}
                        {item.country || 'India'}
                      </div>
                    </div>
                  </div>

                  {isSelected && <Check className="w-4 h-4 text-primary shrink-0 ml-2" />}
                </button>
              );
            })
          )}
        </div>

        {/* Footer info */}
        <div className="p-3 bg-muted/40 border-t border-border flex items-center justify-between text-[11px] text-muted-foreground">
          <span>Powered by OpenStreetMap & Photon</span>
          <button
            type="button"
            onClick={closeCityPicker}
            className="hover:text-foreground font-medium cursor-pointer"
          >
            Close
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
