import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';

import type { Locale } from '../domain/types';
import { DICTIONARIES, LOCALES, LOCALE_NAMES, type TranslationKey } from './locales';

export { LOCALES, LOCALE_NAMES };
export type { TranslationKey };

export const FALLBACK_LOCALE: Locale = 'en';

/** "ko-KR" · "ja_JP" · "es-419" 같은 로케일 태그를 지원 4개 언어로 정규화 */
export function normalizeLocale(raw: string | null | undefined): Locale {
  if (!raw) return FALLBACK_LOCALE;
  const lower = raw.toLowerCase();
  if (lower.startsWith('ko')) return 'ko';
  if (lower.startsWith('ja')) return 'ja';
  if (lower.startsWith('es')) return 'es';
  if (lower.startsWith('en')) return 'en';
  return FALLBACK_LOCALE;
}

/** 기기 언어 자동 감지 (미지원 언어는 영어 fallback) */
export function detectDeviceLocale(): Locale {
  try {
    const intlLocale = Intl.DateTimeFormat().resolvedOptions().locale;
    if (intlLocale) return normalizeLocale(intlLocale);
  } catch {
    // Intl 미지원 환경은 navigator로 폴백
  }
  try {
    const nav = (globalThis as { navigator?: { language?: string } }).navigator;
    if (nav?.language) return normalizeLocale(nav.language);
  } catch {
    // ignore
  }
  return FALLBACK_LOCALE;
}

export function interpolate(template: string, params?: Record<string, string | number>): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, key: string) => {
    const value = params[key];
    return value === undefined ? match : String(value);
  });
}

export interface I18nContextValue {
  locale: Locale;
  localeName: string;
  deviceLocale: Locale;
  setLocale: (locale: Locale) => void;
  t: (key: TranslationKey, params?: Record<string, string | number>) => string;
  /** ISO 시각을 "3분 전" 형태의 현재 언어 문자열로 변환 */
  formatAgo: (iso: string, nowMs?: number) => string;
  /** 남은 시간을 "H시간 M분 S초 남음" 형태로 변환 */
  formatRemaining: (hours: number, minutes: number, seconds: number) => string;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export function I18nProvider({
  children,
  initialLocale,
}: {
  children: React.ReactNode;
  initialLocale?: Locale;
}) {
  const [deviceLocale] = useState<Locale>(() => initialLocale ?? detectDeviceLocale());
  const [locale, setLocale] = useState<Locale>(deviceLocale);

  const t = useCallback(
    (key: TranslationKey, params?: Record<string, string | number>) => {
      const dict = DICTIONARIES[locale] ?? DICTIONARIES[FALLBACK_LOCALE];
      return interpolate(dict[key] ?? DICTIONARIES.ko[key] ?? key, params);
    },
    [locale],
  );

  const formatAgo = useCallback(
    (iso: string, nowMs: number = Date.now()) => {
      const diff = Math.max(0, nowMs - new Date(iso).getTime());
      const minutes = Math.floor(diff / 60000);
      if (minutes < 1) return t('timeJustNow');
      if (minutes < 60) return t('timeMinutesAgo', { n: minutes });
      return t('timeHoursAgo', { n: Math.floor(minutes / 60) });
    },
    [t],
  );

  const formatRemaining = useCallback(
    (hours: number, minutes: number, seconds: number) =>
      t('timerRemaining', { h: hours, m: minutes, s: seconds }),
    [t],
  );

  const value = useMemo<I18nContextValue>(
    () => ({
      locale,
      localeName: LOCALE_NAMES[locale],
      deviceLocale,
      setLocale,
      t,
      formatAgo,
      formatRemaining,
    }),
    [locale, deviceLocale, t, formatAgo, formatRemaining],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n must be used inside I18nProvider');
  return ctx;
}
