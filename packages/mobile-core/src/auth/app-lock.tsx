import React, { createContext, useContext, useState, useEffect, useRef, useCallback } from 'react';
import { AppState, AppStateStatus } from 'react-native';
import * as LocalAuthentication from 'expo-local-authentication';
import * as SecureStore from 'expo-secure-store';
import { haptic } from '../utils/haptics';

const PIN_STORE_KEY = 'turfhub_owner_app_pin';
const AUTO_LOCK_TIMEOUT_MS = 5 * 60 * 1000; // 5 minutes inactivity

export interface AppLockContextValue {
  isLocked: boolean;
  hasPinSet: boolean;
  isBiometricSupported: boolean;
  unlockWithBiometrics: () => Promise<boolean>;
  unlockWithPin: (pin: string) => Promise<boolean>;
  setPin: (newPin: string) => Promise<void>;
  lockNow: () => void;
}

const AppLockContext = createContext<AppLockContextValue | null>(null);

export interface AppLockProviderProps {
  children: React.ReactNode;
  enabled?: boolean;
}

export function AppLockProvider({ children, enabled = true }: AppLockProviderProps) {
  const [isLocked, setIsLocked] = useState(enabled);
  const [hasPinSet, setHasPinSet] = useState(false);
  const [isBiometricSupported, setIsBiometricSupported] = useState(false);

  const backgroundTimestamp = useRef<number | null>(null);

  useEffect(() => {
    if (!enabled) {
      setIsLocked(false);
      return;
    }

    async function checkCapabilities() {
      try {
        const hasHardware = await LocalAuthentication.hasHardwareAsync();
        const isEnrolled = await LocalAuthentication.isEnrolledAsync();
        setIsBiometricSupported(hasHardware && isEnrolled);

        const storedPin = await SecureStore.getItemAsync(PIN_STORE_KEY);
        setHasPinSet(!!storedPin);
      } catch (err) {
        console.warn('AppLock capabilities check failed:', err);
      }
    }
    checkCapabilities();
  }, [enabled]);

  // Handle app state changes (auto-lock after 5 minutes backgrounded)
  useEffect(() => {
    if (!enabled) return;

    const subscription = AppState.addEventListener('change', (nextAppState: AppStateStatus) => {
      if (nextAppState === 'background' || nextAppState === 'inactive') {
        backgroundTimestamp.current = Date.now();
      } else if (nextAppState === 'active') {
        if (backgroundTimestamp.current) {
          const elapsed = Date.now() - backgroundTimestamp.current;
          if (elapsed >= AUTO_LOCK_TIMEOUT_MS) {
            setIsLocked(true);
          }
          backgroundTimestamp.current = null;
        }
      }
    });

    return () => subscription.remove();
  }, [enabled]);

  const unlockWithBiometrics = useCallback(async (): Promise<boolean> => {
    try {
      const result = await LocalAuthentication.authenticateAsync({
        promptMessage: 'Unlock TurfHub Owner',
        cancelLabel: 'Use PIN',
        fallbackLabel: 'Enter PIN',
        disableDeviceFallback: false,
      });
      if (result.success) {
        setIsLocked(false);
        haptic.success();
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }, []);

  const unlockWithPin = useCallback(async (pin: string): Promise<boolean> => {
    try {
      const storedPin = await SecureStore.getItemAsync(PIN_STORE_KEY);
      if (storedPin && storedPin === pin) {
        setIsLocked(false);
        haptic.success();
        return true;
      }
      haptic.error();
      return false;
    } catch {
      haptic.error();
      return false;
    }
  }, []);

  const setPin = useCallback(async (newPin: string): Promise<void> => {
    await SecureStore.setItemAsync(PIN_STORE_KEY, newPin, {
      keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK,
    });
    setHasPinSet(true);
  }, []);

  const lockNow = useCallback(() => {
    setIsLocked(true);
  }, []);

  const value = {
    isLocked,
    hasPinSet,
    isBiometricSupported,
    unlockWithBiometrics,
    unlockWithPin,
    setPin,
    lockNow,
  };

  return <AppLockContext.Provider value={value}>{children}</AppLockContext.Provider>;
}

export function useAppLock(): AppLockContextValue {
  const ctx = useContext(AppLockContext);
  if (!ctx) {
    throw new Error('useAppLock must be used within an AppLockProvider');
  }
  return ctx;
}
