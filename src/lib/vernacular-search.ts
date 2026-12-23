/**
 * Wiederverwendbare Namenssuche aus der Exotimap-Kladogramm-Routine:
 * Normalisierung, Synonym- und Trivialnamen-Matching, Sprach-Fallback.
 * Ohne Kladogramm-UI oder Baum-Zustände.
 */

import vernacularCatalog from "@/lib/data/vernacular-names.json";

export const SEARCH_LOCALES = [
  "de",
  "en",
  "pt",
  "es",
  "fr",
  "it",
  "ja",
  "zh",
  "hi",
] as const;
export type SearchLocale = (typeof SEARCH_LOCALES)[number];

/** Sprachen im Header-Umschalter, Teilmenge von SEARCH_LOCALES. */
export const HEADER_LOCALES = [
  "de",
  "en",
  "es",
  "pt",
  "fr",
  "it",
  "ja",
] as const satisfies readonly SearchLocale[];
export type HeaderLocale = (typeof HEADER_LOCALES)[number];

const LANGUAGE_ALIASES: Record<string, SearchLocale> = {
  de: "de",
  deu: "de",
  ger: "de",
  german: "de",
  deutsch: "de",
  en: "en",
  eng: "en",
  english: "en",
  pt: "pt",
  por: "pt",
  portuguese: "pt",
  es: "es",
  spa: "es",
  esl: "es",
  spanish: "es",
  fr: "fr",
  fra: "fr",
  fre: "fr",
  french: "fr",
  it: "it",
  ita: "it",
  italian: "it",
  ja: "ja",
  jpn: "ja",
  jp: "ja",
  japanese: "ja",
  zh: "zh",
  zho: "zh",
  chi: "zh",
  cmn: "zh",
  yue: "zh",
  chinese: "zh",
  "zh-hans": "zh",
  "zh-hant": "zh",
  "zh-cn": "zh",
  "zh-tw": "zh",
  "zh-hk": "zh",
  "zh-sg": "zh",
  hi: "hi",
  hin: "hi",
  hindi: "hi",
};

type VernacularCatalog = {
  scientificNames?: string[];
  entries?: { name: string; taxon: string }[];
};

const catalog = vernacularCatalog as VernacularCatalog;

export type VernacularNameRecord = {
  name: string;
  language_code?: string | null;
  is_preferred?: boolean | null;
};

export type SearchableSpecies = {
  id: string;
  scientificName: string;
  genusName: string;
  familyName: string;
  familyAliases?: string[];
  synonyms: string[];
  vernaculars: VernacularNameRecord[];
};

export type NameSearchIndex = {
  species: SearchableSpecies[];
  genusNames: Set<string>;
  scientificKeys: Set<string>;
};

/**
 * Namensfaltung: lateinische Diakritika entfernen, Unicode-Buchstaben,
 * Ziffern und kombinierende Zeichen behalten (`\p{L}\p{N}\p{M}`),
 * damit CJK/Devanagari suchbar bleiben.
 */
export function foldName(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .normalize("NFC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\p{M}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function resolveSearchLocale(
  value: string | null | undefined,
): SearchLocale | null {
  const raw = value?.trim().toLowerCase() ?? "";
  if (!raw) return null;
  if (LANGUAGE_ALIASES[raw]) return LANGUAGE_ALIASES[raw];
  const base = raw.split(/[-_]/)[0] ?? "";
  if (base && LANGUAGE_ALIASES[base]) return LANGUAGE_ALIASES[base];
  const short = raw.slice(0, 2);
  return LANGUAGE_ALIASES[short] ?? null;
}

export function normalizeLanguageCode(
  value: string | null | undefined,
  fallback: SearchLocale = "de",
): SearchLocale {
  return resolveSearchLocale(value) ?? fallback;
}

/** ISO-639-1 für Badges: `jpn` → `ja`, unbekannte 2-Zeichen-Codes bleiben erhalten. */
export function canonicalLanguageCode(value: string | null | undefined): string {
  const resolved = resolveSearchLocale(value);
  if (resolved) return resolved;
  const raw = value?.trim().toLowerCase() ?? "";
  if (/^[a-z]{2}$/.test(raw)) return raw;
  return raw.slice(0, 2);
}

export function isSearchLocale(value: string | null | undefined): value is SearchLocale {
  return Boolean(value && (SEARCH_LOCALES as readonly string[]).includes(value));
}

/** Datenbank-Codes, unter denen dieselbe Anzeigesprache gespeichert sein kann. */
export function languageCodesForLocale(language = "de"): string[] {
  const locale = normalizeLanguageCode(language);
  return [
    ...new Set(
      Object.entries(LANGUAGE_ALIASES)
        .filter(([, mapped]) => mapped === locale)
        .map(([code]) => code),
    ),
  ];
}

/**
 * Sprach-Fallback wie Exotimap `textByLang`:
 * aktive Sprache → Englisch → Deutsch → bevorzugter Name → erster Name.
 */
export function pickLocalizedName(
  names: VernacularNameRecord[],
  language = "de",
): string {
  const lang = normalizeLanguageCode(language);
  const cleaned = names
    .map((item) => ({
      ...item,
      name: item.name.trim(),
      language: item.language_code
        ? normalizeLanguageCode(item.language_code, lang)
        : null,
    }))
    .filter((item) => item.name);

  const inLang = cleaned.filter((item) => item.language === lang);
  const preferredLang = inLang.find((item) => item.is_preferred);
  if (preferredLang) return preferredLang.name;
  if (inLang[0]) return inLang[0].name;

  if (lang !== "en") {
    const english = cleaned.filter((item) => item.language === "en");
    const preferredEn = english.find((item) => item.is_preferred);
    if (preferredEn) return preferredEn.name;
    if (english[0]) return english[0].name;
  }
  if (lang !== "de") {
    const german = cleaned.filter((item) => item.language === "de");
    const preferredDe = german.find((item) => item.is_preferred);
    if (preferredDe) return preferredDe.name;
    if (german[0]) return german[0].name;
  }

  const preferred = cleaned.find((item) => item.is_preferred);
  return preferred?.name ?? cleaned[0]?.name ?? "";
}

export function splitVernacularParts(name: string): string[] {
  return name
    .split(/[,;]/)
    .map((part) => part.trim())
    .filter(Boolean);
}

/**
 * 0 = exakter Name, 1 = eigenständiges Wort, 2 = Teilwort-Präfix.
 * Gattungs-Sperren unterdrücken unscharfe Treffer.
 */
export function scoreNameMatch(
  folded: string,
  needle: string,
  genusLocked: boolean,
): number | null {
  if (needle.length < 2 || !folded) return null;
  if (folded === needle) return 0;
  const tokens = folded.split(" ").filter(Boolean);
  if (tokens.includes(needle)) return 1;
  if (genusLocked) return null;
  if (
    needle.length >= 3 &&
    tokens.some((token) => token.startsWith(needle) && token.length > needle.length)
  ) {
    return 2;
  }
  return null;
}

export function synonymLabelMatches(synonym: string, needle: string): boolean {
  const folded = foldName(synonym);
  if (folded === needle) return true;
  const tokens = folded.split(" ");
  if (needle.includes(" ") || needle.length >= 8) return folded.startsWith(needle);
  return tokens.slice(1).some((part) => part.startsWith(needle));
}

export function fallbackVernacularEntries(): { name: string; taxon: string }[] {
  const scientificKeys = new Set(
    (catalog.scientificNames ?? []).map((name) => foldName(name)),
  );
  /** Mehrere Arten dürfen denselben Trivialnamen tragen — kein stilles Verschlucken. */
  const out: { name: string; taxon: string }[] = [];
  const seen = new Set<string>();
  for (const entry of catalog.entries ?? []) {
    const key = foldName(entry.name);
    if (!key || scientificKeys.has(key)) continue;
    const taxonKey = foldName(entry.taxon);
    const dedupe = `${key}::${taxonKey}`;
    if (seen.has(dedupe)) continue;
    seen.add(dedupe);
    out.push({ name: entry.name, taxon: entry.taxon });
  }
  return out;
}

export function fallbackScientificKeys(): Set<string> {
  return new Set((catalog.scientificNames ?? []).map((name) => foldName(name)));
}

function labelsOf(species: SearchableSpecies, genusLocked: boolean): string[] {
  const labels = [
    species.scientificName,
    species.genusName,
    species.familyName,
    ...(species.familyAliases ?? []),
    ...species.synonyms,
  ];
  if (!genusLocked) {
    for (const vernacular of species.vernaculars) {
      labels.push(...splitVernacularParts(vernacular.name));
    }
  }
  return labels.filter(Boolean);
}

export function speciesMatchScore(
  species: SearchableSpecies,
  query: string,
  genusLocked = false,
): number | null {
  const needle = foldName(query);
  if (needle.length < 2) return 0;
  if (genusLocked && foldName(species.genusName) !== needle) return null;
  let best: number | null = null;
  for (const label of labelsOf(species, genusLocked)) {
    const score = scoreNameMatch(foldName(label), needle, genusLocked);
    if (score === null) continue;
    if (best === null || score < best) best = score;
    if (best === 0) return 0;
  }
  return best;
}

export function speciesMatchesQuery(
  species: SearchableSpecies,
  query: string,
  genusLocked = false,
): boolean {
  return speciesMatchScore(species, query, genusLocked) !== null;
}

export function matchNameIndex(index: NameSearchIndex, query: string): string[] {
  const needle = foldName(query);
  if (needle.length < 2) return index.species.map((item) => item.id);
  const genusLocked = index.genusNames.has(needle);
  const scored = index.species
    .map((species) => ({
      id: species.id,
      score: speciesMatchScore(species, query, genusLocked),
    }))
    .filter((item): item is { id: string; score: number } => item.score !== null);
  const hasTightHit = scored.some((item) => item.score <= 1);
  return scored
    .filter((item) => (hasTightHit ? item.score <= 1 : true))
    .map((item) => item.id);
}

export function buildNameSearchIndex(
  species: SearchableSpecies[],
): NameSearchIndex {
  const genusNames = new Set<string>();
  const scientificKeys = new Set<string>(fallbackScientificKeys());
  for (const item of species) {
    const genus = foldName(item.genusName);
    if (genus) genusNames.add(genus);
    const scientific = foldName(item.scientificName);
    if (scientific) scientificKeys.add(scientific);
  }
  return { species, genusNames, scientificKeys };
}
