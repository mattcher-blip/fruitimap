"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  APP_LOCALE_PARAM,
  headerLocaleOrDefault,
  localeBadge,
  readAppLocale,
  readStoredAppLocale,
  subscribeAppLocale,
  writeAppLocale,
} from "@/lib/app-locale";
import { HEADER_LOCALES, type HeaderLocale } from "@/lib/vernacular-search";
import styles from "./AppNav.module.css";

const LOCALE_LABELS: Record<HeaderLocale, string> = {
  de: "Deutsch",
  en: "English",
  es: "Español",
  pt: "Português",
  fr: "Français",
  it: "Italiano",
  ja: "日本語",
};

export function LanguageSwitcher() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [locale, setLocale] = useState<HeaderLocale>("de");
  const [ready, setReady] = useState(false);
  const pendingLocale = useRef<HeaderLocale | null>(null);

  useEffect(() => {
    return subscribeAppLocale((next) => {
      setLocale(headerLocaleOrDefault(next));
    });
  }, []);

  useEffect(() => {
    const urlLang = searchParams.get(APP_LOCALE_PARAM);
    if (pendingLocale.current) {
      if (urlLang && headerLocaleOrDefault(urlLang) === pendingLocale.current) {
        pendingLocale.current = null;
      } else {
        return;
      }
    }

    if (urlLang) {
      const next = headerLocaleOrDefault(urlLang);
      setLocale(next);
      writeAppLocale(next);
      setReady(true);
      return;
    }

    const next = headerLocaleOrDefault(readStoredAppLocale() || readAppLocale());
    setLocale(next);
    writeAppLocale(next);
    setReady(true);
    const livePath = window.location.pathname;
    const params = new URLSearchParams(window.location.search);
    params.set(APP_LOCALE_PARAM, next);
    const qs = params.toString();
    window.history.replaceState(window.history.state, "", qs ? `${livePath}?${qs}` : livePath);
  }, [pathname, router, searchParams]);

  function onChange(nextRaw: string) {
    const next = headerLocaleOrDefault(nextRaw);
    pendingLocale.current = next;
    setLocale(next);
    writeAppLocale(next);
    const livePath = window.location.pathname;
    const params = new URLSearchParams(window.location.search);
    params.set(APP_LOCALE_PARAM, next);
    const qs = params.toString();
    const href = qs ? `${livePath}?${qs}` : livePath;
    window.history.replaceState(window.history.state, "", href);
    router.replace(href, { scroll: false });
  }

  return (
    <label className={styles.localeSwitch}>
      <span className={styles.srOnly}>Sprache</span>
      <select
        className={styles.localeSelect}
        aria-label="Sprache"
        value={ready ? locale : "de"}
        onChange={(event) => onChange(event.target.value)}
      >
        {HEADER_LOCALES.map((code) => (
          <option key={code} value={code}>
            {localeBadge(code)} · {LOCALE_LABELS[code]}
          </option>
        ))}
      </select>
    </label>
  );
}
