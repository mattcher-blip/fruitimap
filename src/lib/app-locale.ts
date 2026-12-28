/** App-weite Anzeigesprache: LocalStorage, URL-Param `lang`, Book-Stream. */

import {
  DEFAULT_BOOK_LANGUAGE,
  parseBookLanguage,
} from "@/lib/book-sort";
import {
  HEADER_LOCALES,
  canonicalLanguageCode,
  type HeaderLocale,
  type SearchLocale,
} from "@/lib/vernacular-search";
import {
  readBookStreamState,
  writeBookStreamState,
} from "@/frucht-buch/book-storage";

export const APP_LOCALE_KEY = "fruitimap.locale";
export const APP_LOCALE_EVENT = "fruitimap:locale";
export const APP_LOCALE_PARAM = "lang";
const APP_LOCALE_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

function canUseStorage() {
  return typeof window !== "undefined";
}

export function isHeaderLocale(value: string | null | undefined): value is HeaderLocale {
  return Boolean(value && (HEADER_LOCALES as readonly string[]).includes(value));
}

export function parseAppLocale(value: string | null | undefined): SearchLocale {
  return parseBookLanguage(value) as SearchLocale;
}

export function headerLocaleOrDefault(value: string | null | undefined): HeaderLocale {
  const parsed = parseAppLocale(value);
  return isHeaderLocale(parsed) ? parsed : DEFAULT_BOOK_LANGUAGE;
}

export function localeBadge(value: string | null | undefined): string {
  return canonicalLanguageCode(parseAppLocale(value)).toUpperCase();
}

function readLocaleCookie(): SearchLocale | null {
  if (!canUseStorage()) return null;
  const parts = document.cookie.split(";");
  for (const part of parts) {
    const [rawKey, ...rest] = part.trim().split("=");
    if (rawKey !== APP_LOCALE_KEY) continue;
    const value = decodeURIComponent(rest.join("="));
    if (value) return parseAppLocale(value);
  }
  return null;
}

function writeLocaleCookie(locale: SearchLocale) {
  if (!canUseStorage()) return;
  document.cookie = `${APP_LOCALE_KEY}=${encodeURIComponent(locale)}; path=/; max-age=${APP_LOCALE_COOKIE_MAX_AGE}; samesite=lax`;
}

export function readStoredAppLocale(): SearchLocale {
  if (!canUseStorage()) return DEFAULT_BOOK_LANGUAGE;
  try {
    const stored = window.localStorage.getItem(APP_LOCALE_KEY);
    if (stored) return parseAppLocale(stored);
  } catch {
    /* Storage kann blockiert sein */
  }
  const cookieLocale = readLocaleCookie();
  if (cookieLocale) return cookieLocale;
  return parseAppLocale(readBookStreamState().language);
}

export function readAppLocale(): SearchLocale {
  if (!canUseStorage()) return DEFAULT_BOOK_LANGUAGE;
  const urlLang = new URLSearchParams(window.location.search).get(APP_LOCALE_PARAM);
  if (urlLang) return parseAppLocale(urlLang);
  return readStoredAppLocale();
}

function syncBookStreamLanguage(locale: SearchLocale) {
  const stream = readBookStreamState();
  if (stream.language === locale) return;
  writeBookStreamState({ ...stream, language: locale });
}

export function applyAppLocale(locale: SearchLocale) {
  if (typeof document === "undefined") return;
  document.documentElement.lang = locale;
}

export function writeAppLocale(value: string) {
  if (!canUseStorage()) return;
  const locale = parseAppLocale(value);
  try {
    window.localStorage.setItem(APP_LOCALE_KEY, locale);
  } catch {
    /* Storage kann blockiert sein */
  }
  writeLocaleCookie(locale);
  syncBookStreamLanguage(locale);
  applyAppLocale(locale);
  window.dispatchEvent(new CustomEvent<SearchLocale>(APP_LOCALE_EVENT, { detail: locale }));
}

export function subscribeAppLocale(onChange: (locale: SearchLocale) => void) {
  if (!canUseStorage()) return () => undefined;
  const onCustom = (event: Event) => {
    const detail = (event as CustomEvent<SearchLocale>).detail;
    onChange(parseAppLocale(detail));
  };
  const onStorage = (event: StorageEvent) => {
    if (event.key !== APP_LOCALE_KEY) return;
    onChange(parseAppLocale(event.newValue));
  };
  window.addEventListener(APP_LOCALE_EVENT, onCustom);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(APP_LOCALE_EVENT, onCustom);
    window.removeEventListener("storage", onStorage);
  };
}
