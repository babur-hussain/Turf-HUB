'use client';

import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { getBrowserApiClient } from '@/lib/api/browser';
import { detectCurrentLocation } from './city-service';
import { toast } from 'sonner';

const STORAGE_KEY = 'turfhub_selected_city';
const STORAGE_STATE_KEY = 'turfhub_selected_state';

function getStoredCityItem(key: string): string | null {
  if (typeof window === 'undefined') return null;
  try {
    // eslint-disable-next-line no-restricted-globals -- Storing non-sensitive UI preference for user city selection
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function setStoredCityItem(key: string, value: string): void {
  if (typeof window === 'undefined') return;
  try {
    // eslint-disable-next-line no-restricted-globals -- Storing non-sensitive UI preference for user city selection
    localStorage.setItem(key, value);
  } catch {
    // ignore
  }
}

export interface CityContextValue {
  selectedCity: string;
  selectedState?: string;
  isDetecting: boolean;
  liveCities: string[];
  isPickerOpen: boolean;
  setCity: (city: string, state?: string) => void;
  autoDetectCity: (notify?: boolean, preferGps?: boolean) => Promise<string | null>;
  openCityPicker: () => void;
  closeCityPicker: () => void;
}

const CityContext = createContext<CityContextValue | null>(null);

export function CityProvider({ children }: { children: React.ReactNode }) {
  const [selectedCity, setSelectedCity] = useState<string>('');
  const [selectedState, setSelectedState] = useState<string | undefined>(undefined);
  const [isDetecting, setIsDetecting] = useState<boolean>(false);
  const [liveCities, setLiveCities] = useState<string[]>([]);
  const [isPickerOpen, setIsPickerOpen] = useState<boolean>(false);

  // 1. Fetch live cities from backend on mount
  useEffect(() => {
    async function loadLiveCities() {
      try {
        const client = getBrowserApiClient();
        const res = await client.get<string[]>('/meta/cities');
        if (Array.isArray(res) && res.length > 0) {
          setLiveCities(res);
        }
      } catch {
        // Fallback
      }
    }
    loadLiveCities();
  }, []);

  // 2. Set city helper
  const setCity = useCallback((city: string, state?: string) => {
    if (!city) return;
    setSelectedCity(city);
    if (state) setSelectedState(state);
    setStoredCityItem(STORAGE_KEY, city);
    if (state) setStoredCityItem(STORAGE_STATE_KEY, state);
  }, []);

  // 3. Auto-detect location
  const autoDetectCity = useCallback(
    async (notify = true, preferGps = false): Promise<string | null> => {
      setIsDetecting(true);
      try {
        const detected = await detectCurrentLocation(liveCities, preferGps);
        if (detected.city) {
          setCity(detected.city, detected.state);
          if (notify) {
            toast.success(
              `📍 Detected location: ${detected.city}${
                detected.state ? `, ${detected.state}` : ''
              }`,
            );
          }
          return detected.city;
        }
        return null;
      } catch {
        if (notify) {
          toast.error('Unable to auto-detect location. Please search for your city.');
        }
        return null;
      } finally {
        setIsDetecting(false);
      }
    },
    [liveCities, setCity],
  );

  // 4. Initialize city on first launch: restore from localStorage OR auto-detect
  useEffect(() => {
    const stored = getStoredCityItem(STORAGE_KEY);
    const storedState = getStoredCityItem(STORAGE_STATE_KEY);
    if (stored) {
      setSelectedCity(stored);
      if (storedState) setSelectedState(storedState);
      return;
    }

    // No stored city: auto-detect quietly via IP without prompt
    autoDetectCity(false, false);
  }, [autoDetectCity]);

  // Fallback if still empty after initial check
  useEffect(() => {
    if (!selectedCity && liveCities.length > 0) {
      setSelectedCity(liveCities[0]!);
    }
  }, [selectedCity, liveCities]);

  const openCityPicker = useCallback(() => setIsPickerOpen(true), []);
  const closeCityPicker = useCallback(() => setIsPickerOpen(false), []);

  const value: CityContextValue = {
    selectedCity: selectedCity || liveCities[0] || 'Betul',
    selectedState,
    isDetecting,
    liveCities,
    isPickerOpen,
    setCity,
    autoDetectCity,
    openCityPicker,
    closeCityPicker,
  };

  return <CityContext.Provider value={value}>{children}</CityContext.Provider>;
}

export function useCity(): CityContextValue {
  const ctx = useContext(CityContext);
  if (!ctx) {
    throw new Error('useCity must be used within a CityProvider');
  }
  return ctx;
}
