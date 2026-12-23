"use client";

import { useEffect, useState } from "react";
import { DEFAULT_BOOK_LANGUAGE } from "@/lib/book-sort";
import {
  applyAppLocale,
  readAppLocale,
  subscribeAppLocale,
} from "@/lib/app-locale";
import type { SearchLocale } from "@/lib/vernacular-search";

export function useAppLocale(): SearchLocale {
  const [locale, setLocale] = useState<SearchLocale>(DEFAULT_BOOK_LANGUAGE);

  useEffect(() => {
    const current = readAppLocale();
    setLocale(current);
    applyAppLocale(current);
    return subscribeAppLocale((next) => {
      setLocale(next);
      applyAppLocale(next);
    });
  }, []);

  return locale;
}
