"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import {
  APP_LOCALE_PARAM,
  headerLocaleOrDefault,
  localeBadge,
  readAppLocale,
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

  useEffect(() => {
    const current = headerLocaleOrDefault(readAppLocale());
    setLocale(current);
    writeAppLocale(current);
    setReady(true);
    return subscribeAppLocale((next) => {
      setLocale(headerLocaleOrDefault(next));
    });
  }, []);

  useEffect(() => {
    const urlLang = searchParams.get(APP_LOCALE_PARAM);
    if (!urlLang) return;
    const next = headerLocaleOrDefault(urlLang);
    if (next !== locale) {
      writeAppLocale(next);
      setLocale(next);
    }
  }, [searchParams, locale]);

  function onChange(nextRaw: string) {
    const next = headerLocaleOrDefault(nextRaw);
    setLocale(next);
    writeAppLocale(next);
    const params = new URLSearchParams(searchParams.toString());
    params.set(APP_LOCALE_PARAM, next);
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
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
