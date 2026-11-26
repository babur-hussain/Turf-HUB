import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { mobileApi } from '../api/api-client';
import { locationService } from './location-service';
import { MAJOR_INDIAN_CITIES } from './cities';
import { haptic } from '../utils/haptics';

const STORAGE_KEY = 'TURFHUB_SELECTED_CITY';
const DEFAULT_CITY = 'Bengaluru';

export interface CityContextValue {
  selectedCity: string;
  isDetecting: boolean;
  availableCities: string[];
  liveCities: string[];
  isPickerOpen: boolean;
  setCity: (city: string) => Promise<void>;
  autoDetectCity: () => Promise<{ success: boolean; city?: string }>;
  openCityPicker: () => void;
  closeCityPicker: () => void;
}

const CityContext = createContext<CityContextValue | null>(null);

export interface CityProviderProps {
  children: React.ReactNode;
}

export function CityProvider({ children }: CityProviderProps) {
  const [selectedCity, setSelectedCityState] = useState<string>(DEFAULT_CITY);
  const [isDetecting, setIsDetecting] = useState<boolean>(false);
  const [liveCities, setLiveCities] = useState<string[]>([]);
  const [isPickerOpen, setIsPickerOpen] = useState<boolean>(false);

  // 1. Fetch live cities from backend on mount
  useEffect(() => {
    async function fetchLiveCities() {
      try {
        const cities = await mobileApi.get<string[]>('/meta/cities');
        if (Array.isArray(cities) && cities.length > 0) {
          setLiveCities(cities);
        }
      } catch {
        // Fallback to defaults if backend unavailable
      }
    }
    fetchLiveCities();
  }, []);

  // 2. Restore persisted city or auto-detect on first launch
  useEffect(() => {
    async function initCity() {
      try {
        const stored = await AsyncStorage.getItem(STORAGE_KEY);
        if (stored) {
          setSelectedCityState(stored);
          return;
        }

        // If no stored city, check if location permission is already granted or detect
        const hasPermission = await locationService.checkPermission();
        if (hasPermission) {
          setIsDetecting(true);
          const res = await locationService.detectCurrentCity();
          if (res.success && res.city) {
            setSelectedCityState(res.city);
            await AsyncStorage.setItem(STORAGE_KEY, res.city);
          }
          setIsDetecting(false);
        }
      } catch {
        // Retain default city
      }
    }
    initCity();
  }, []);

  const setCity = useCallback(async (city: string) => {
    setSelectedCityState(city);
    haptic.selection();
    try {
      await AsyncStorage.setItem(STORAGE_KEY, city);
    } catch {
      // ignore
    }
  }, []);

  const autoDetectCity = useCallback(async () => {
    setIsDetecting(true);
    haptic.light();
    try {
      const res = await locationService.detectCurrentCity();
      if (res.success && res.city) {
        await setCity(res.city);
        haptic.success();
        return { success: true, city: res.city };
      } else {
        haptic.warning();
        return { success: false };
      }
    } finally {
      setIsDetecting(false);
    }
  }, [setCity]);

  const openCityPicker = useCallback(() => {
    haptic.selection();
    setIsPickerOpen(true);
  }, []);

  const closeCityPicker = useCallback(() => {
    setIsPickerOpen(false);
  }, []);

  const availableCities = useMemo(() => {
    const list = [...liveCities];
    for (const item of MAJOR_INDIAN_CITIES) {
      if (!list.includes(item.city)) {
        list.push(item.city);
      }
    }
    if (selectedCity && !list.includes(selectedCity)) {
      list.unshift(selectedCity);
    }
    return list;
  }, [liveCities, selectedCity]);

  const value = {
    selectedCity,
    isDetecting,
    availableCities,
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
