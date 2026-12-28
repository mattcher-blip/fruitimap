/** Deterministische Buch-Sortierung für den paginierten Artenseiten-Strom. */

import { normalizeLanguageCode, pickLocalizedName } from "@/lib/vernacular-search";


export const BOOK_SORT_MODES = [
  "curated",
  "family",
  "scientific",
  "vernacular",
  "flavor",
  "usda",
] as const;

export type BookSortMode = (typeof BOOK_SORT_MODES)[number];

export const DEFAULT_BOOK_SORT: BookSortMode = "curated";
export const DEFAULT_BOOK_LANGUAGE = "de";

export const BOOK_SORT_OPTIONS: { value: BookSortMode; label: string }[] = [
  { value: "curated", label: "Kuratiert / Entdecker" },
  { value: "family", label: "Familie A–Z" },
  { value: "scientific", label: "Wissenschaftlicher Name A–Z" },
  { value: "vernacular", label: "Trivialname A–Z" },
  { value: "flavor", label: "Geschmack / Kochecke" },
  { value: "usda", label: "USDA-Klimazone" },
];

const FLAVOR_ORDER = ["sweet", "mild", "aromatic", "sour", "bitter"] as const;

export type BookSortKey = {
  id: string;
  scientificName: string;
  genusName: string;
  familyName: string;
  vernacularName: string;
  tastes: string[];
  usdaZones: number[];
  hasPhoto: boolean;
  dataTier: 1 | 2;
};

export function parseBookSort(value: string | null | undefined): BookSortMode {
  return BOOK_SORT_MODES.includes(value as BookSortMode)
    ? (value as BookSortMode)
    : DEFAULT_BOOK_SORT;
}

export function parseBookLanguage(value: string | null | undefined): string {
  return normalizeLanguageCode(value, DEFAULT_BOOK_LANGUAGE);
}

export function pickVernacularName(
  names: { name: string; language_code?: string | null; is_preferred?: boolean | null }[],
  language = DEFAULT_BOOK_LANGUAGE,
): string {
  return pickLocalizedName(names, parseBookLanguage(language));
}

/** Namen der aktiven Sprache, sonst Englisch, sonst Deutsch. */
export function vernacularNamesForFallback<
  T extends { name: string; language_code?: string | null },
>(names: T[], language = DEFAULT_BOOK_LANGUAGE): T[] {
  const lang = parseBookLanguage(language);
  const order = [lang, lang === "en" ? "" : "en", lang === "de" ? "" : "de"].filter(Boolean);
  for (const locale of order) {
    const matched = names.filter((item) => {
      const code = (item.language_code ?? "").trim().toLowerCase();
      if (!code) return locale === lang;
      return code === locale || code.startsWith(`${locale}-`) || code.startsWith(`${locale}_`);
    });
    if (matched.length) return matched;
  }
  return names.filter((item) => item.name.trim());
}

function compareText(a: string, b: string): number {
  return a.localeCompare(b, "de", { sensitivity: "base" });
}

function flavorRank(tastes: string[]): number {
  for (let i = 0; i < FLAVOR_ORDER.length; i += 1) {
    if (tastes.includes(FLAVOR_ORDER[i])) return i;
  }
  return tastes.length ? FLAVOR_ORDER.length : FLAVOR_ORDER.length + 1;
}

function usdaRank(zones: number[]): number {
  const valid = zones.filter((zone) => Number.isFinite(zone) && zone > 0);
  if (!valid.length) return 99;
  return Math.min(...valid);
}

export function compareBookSortKeys(
  a: BookSortKey,
  b: BookSortKey,
  mode: BookSortMode,
): number {
  if (mode === "curated") {
    if (a.hasPhoto !== b.hasPhoto) return a.hasPhoto ? -1 : 1;
    if (a.dataTier !== b.dataTier) return a.dataTier - b.dataTier;
  } else if (mode === "family") {
    const byFamily = compareText(a.familyName, b.familyName);
    if (byFamily !== 0) return byFamily;
  } else if (mode === "vernacular") {
    const aName = a.vernacularName || a.scientificName;
    const bName = b.vernacularName || b.scientificName;
    const byVernacular = compareText(aName, bName);
    if (byVernacular !== 0) return byVernacular;
  } else if (mode === "flavor") {
    const byFlavor = flavorRank(a.tastes) - flavorRank(b.tastes);
    if (byFlavor !== 0) return byFlavor;
  } else if (mode === "usda") {
    const byUsda = usdaRank(a.usdaZones) - usdaRank(b.usdaZones);
    if (byUsda !== 0) return byUsda;
  }

  const byScientific = compareText(a.scientificName, b.scientificName);
  if (byScientific !== 0) return byScientific;
  return a.id.localeCompare(b.id);
}

export function sortBookKeys(keys: BookSortKey[], mode: BookSortMode): string[] {
  return [...keys]
    .sort((a, b) => compareBookSortKeys(a, b, mode))
    .map((key) => key.id);
}
