import React, { createContext, useContext, useState, useMemo, useCallback } from 'react';
import en from './messages/en.json';
import hi from './messages/hi.json';

export type Locale = 'en' | 'hi';

export interface I18nContextValue {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  t: (key: string, params?: Record<string, string | number>) => string;
  tp: (baseKey: string, count: number, params?: Record<string, string | number>) => string;
}

const catalogs: Record<Locale, any> = { en, hi };

export function resolvePluralCategory(locale: Locale, count: number): string {
  try {
    if (typeof Intl !== 'undefined' && typeof Intl.PluralRules === 'function') {
      const tag = locale === 'hi' ? 'hi-IN' : 'en-IN';
      return new Intl.PluralRules(tag).select(count);
    }
  } catch {
    // Fallback if runtime omits Intl.PluralRules
  }
  return count === 1 ? 'one' : 'other';
}

export function translateKey(
  locale: Locale,
  key: string,
  params?: Record<string, string | number>,
): string {
  const keys = key.split('.');
  let val: any = catalogs[locale];

  for (const k of keys) {
    if (val && typeof val === 'object' && k in val) {
      val = val[k];
    } else {
      let fallbackVal: any = catalogs['en'];
      for (const fk of keys) {
        if (fallbackVal && typeof fallbackVal === 'object' && fk in fallbackVal) {
          fallbackVal = fallbackVal[fk];
        } else {
          return key;
        }
      }
      val = fallbackVal;
      break;
    }
  }

  if (typeof val !== 'string') {
    return key;
  }

  if (params) {
    return Object.entries(params).reduce((str, [pKey, pVal]) => {
      return str.replace(new RegExp(`\\{${pKey}\\}`, 'g'), String(pVal));
    }, val);
  }

  return val;
}

export function translatePlural(
  locale: Locale,
  baseKey: string,
  count: number,
  params?: Record<string, string | number>,
): string {
  const mergedParams = { ...params, count };
  if (count === 0) {
    const zeroAttempt = translateKey(locale, `${baseKey}.zero`, mergedParams);
    if (zeroAttempt !== `${baseKey}.zero`) {
      return zeroAttempt;
    }
  }
  const category = resolvePluralCategory(locale, count);
  const categoryKey = `${baseKey}.${category}`;
  const attempt = translateKey(locale, categoryKey, mergedParams);
  if (attempt !== categoryKey) {
    return attempt;
  }
  return translateKey(locale, `${baseKey}.other`, mergedParams);
}

const I18nContext = createContext<I18nContextValue | null>(null);

export interface I18nProviderProps {
  children: React.ReactNode;
  initialLocale?: Locale;
}

export function I18nProvider({ children, initialLocale = 'en' }: I18nProviderProps) {
  const [locale, setLocale] = useState<Locale>(initialLocale);

  const t = useCallback(
    (key: string, params?: Record<string, string | number>): string =>
      translateKey(locale, key, params),
    [locale],
  );

  const tp = useCallback(
    (baseKey: string, count: number, params?: Record<string, string | number>): string =>
      translatePlural(locale, baseKey, count, params),
    [locale],
  );

  const value = useMemo<I18nContextValue>(
    () => ({
      locale,
      setLocale,
      t,
      tp,
    }),
    [locale, t, tp],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useTranslation(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    throw new Error('useTranslation must be used within an I18nProvider');
  }
  return ctx;
}
