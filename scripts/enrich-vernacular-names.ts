/**
 * Stufe 1 Enrichment: Trivialnamen für Fruchtarten.
 * Zielgruppe: species mit used_parts inkl. fruit.
 * Quelle: GBIF Species API (match + vernacularNames), Wikidata P1843 als Fallback.
 * Schreibt nur in vernacular_names, wenn für Art+Sprache noch kein Eintrag existiert.
 *
 *   npx tsx scripts/enrich-vernacular-names.ts --dry-run --limit 25
 *   npx tsx scripts/enrich-vernacular-names.ts --dry-run --limit 25 --locales ja
 *   npx tsx scripts/enrich-vernacular-names.ts --limit 50 --offset 0
 *
 * Env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
 */

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  containsForeignScript,
  isCjkLocale,
  reportScriptLeaks,
} from "../src/lib/script-guard";

const DEFAULT_LIMIT = 25;
const GBIF_SLEEP_MS = 450;
const WIKI_SLEEP_MS = 700;
const MAX_FETCH_ATTEMPTS = 5;
const ID_IN_CHUNK = 50;
const MAX_NAMES_PER_LANGUAGE = 8;
const USER_AGENT = "Fruitimap/0.1 (vernacular-name enrichment; educational catalog)";

const DEFAULT_LOCALES = ["de", "en", "es", "pt", "fr"] as const;
const SUPPORTED_LOCALES = ["de", "en", "es", "pt", "fr", "ja", "zh", "hi"] as const;
type TargetLocale = (typeof SUPPORTED_LOCALES)[number];

const LANGUAGE_ALIASES: Record<string, TargetLocale> = {
  de: "de",
  deu: "de",
  ger: "de",
  german: "de",
  deutsch: "de",
  en: "en",
  eng: "en",
  english: "en",
  es: "es",
  spa: "es",
  esl: "es",
  spanish: "es",
  pt: "pt",
  por: "pt",
  portuguese: "pt",
  fr: "fr",
  fra: "fr",
  fre: "fr",
  french: "fr",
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

const WIKI_LANGS_BY_LOCALE: Record<TargetLocale, string[]> = {
  de: ["de"],
  en: ["en"],
  es: ["es"],
  pt: ["pt"],
  fr: ["fr"],
  ja: ["ja"],
  zh: ["zh", "zh-hans", "zh-hant", "zh-cn", "zh-tw", "zh-hk", "zh-sg"],
  hi: ["hi"],
};

type CliOptions = {
  limit: number;
  offset: number;
  dryRun: boolean;
  help: boolean;
  locales: TargetLocale[];
  blockScriptLeaks: boolean;
};

type TargetSpecies = {
  id: string;
  scientific_name: string;
};

type ExistingVernacular = {
  species_id: string;
  name: string;
  language_code: string;
  is_preferred: boolean | null;
};

type NameHit = {
  name: string;
  language: TargetLocale;
  preferred: boolean;
  source: "gbif" | "wikidata";
};

function loadEnvFiles() {
  for (const name of [".env.local", ".env"]) {
    const file = resolve(process.cwd(), name);
    if (!existsSync(file)) continue;
    for (const raw of readFileSync(file, "utf8").split(/\r?\n/)) {
      const line = raw.trim();
      if (!line || line.startsWith("#")) continue;
      const eq = line.indexOf("=");
      if (eq <= 0) continue;
      const key = line.slice(0, eq).trim();
      let value = line.slice(eq + 1).trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      if (!process.env[key]) process.env[key] = value;
    }
  }
}

function parseLocales(raw: string): TargetLocale[] {
  const locales: TargetLocale[] = [];
  const seen = new Set<TargetLocale>();
  for (const part of raw.split(",")) {
    const mapped = mapLanguage(part);
    if (!mapped) {
      throw new Error(
        `--locales enthält unbekannte Sprache "${part.trim()}". Erlaubt: ${SUPPORTED_LOCALES.join(", ")}`,
      );
    }
    if (seen.has(mapped)) continue;
    seen.add(mapped);
    locales.push(mapped);
  }
  if (locales.length === 0) {
    throw new Error("--locales braucht mindestens eine Sprache");
  }
  return locales;
}

function parseArgs(argv: string[]): CliOptions {
  let limit = DEFAULT_LIMIT;
  let offset = 0;
  let dryRun = false;
  let help = false;
  let blockScriptLeaks = false;
  let locales: TargetLocale[] = [...DEFAULT_LOCALES];
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = argv[i + 1];
    if (arg === "--help" || arg === "-h") help = true;
    else if (arg === "--dry-run") dryRun = true;
    else if (arg === "--block-script-leaks") blockScriptLeaks = true;
    else if (arg === "--limit" && next) {
      limit = Number(next);
      i += 1;
    } else if (arg.startsWith("--limit=")) {
      limit = Number(arg.slice("--limit=".length));
    } else if (arg === "--offset" && next) {
      offset = Number(next);
      i += 1;
    } else if (arg.startsWith("--offset=")) {
      offset = Number(arg.slice("--offset=".length));
    } else if (arg === "--locales" && next) {
      locales = parseLocales(next);
      i += 1;
    } else if (arg.startsWith("--locales=")) {
      locales = parseLocales(arg.slice("--locales=".length));
    } else {
      throw new Error(`Unbekanntes Argument: ${arg}`);
    }
  }
  if (!Number.isInteger(limit) || limit < 1) {
    throw new Error("--limit muss eine ganze Zahl >= 1 sein");
  }
  if (!Number.isInteger(offset) || offset < 0) {
    throw new Error("--offset muss eine ganze Zahl >= 0 sein");
  }
  return { limit, offset, dryRun, help, locales, blockScriptLeaks };
}

function printHelp() {
  console.log(`Trivialnamen für Fruchtarten (Stufe 1)

  npx tsx scripts/enrich-vernacular-names.ts --dry-run --limit 25
  npx tsx scripts/enrich-vernacular-names.ts --dry-run --limit 25 --locales ja
  npx tsx scripts/enrich-vernacular-names.ts --limit 50 --offset 0

  --limit     Anzahl Arten (Standard: 25)
  --offset    Start in der Fruchtarten-Liste
  --locales   kommagetrennte Sprachen (Standard: de,en,es,pt,fr). Optional: ja, zh, hi
  --dry-run   Treffer nur ausgeben, vernacular_names unverändert lassen
  --block-script-leaks  Bricht ab, wenn Nicht-CJK-Namen CJK-Zeichen enthalten

  Zielgruppe: species mit used_parts inkl. fruit.
  Sprachen: de, en, es, pt, fr.
  Schreibt nur, wenn für Art+Sprache noch kein Eintrag existiert.
`);
}

function sleep(ms: number) {
  return new Promise((resolveSleep) => setTimeout(resolveSleep, ms));
}

function requireEnv(names: string[]): string {
  for (const name of names) {
    const value = process.env[name]?.trim();
    if (value) return value;
  }
  throw new Error(`${names.join(" oder ")} fehlt in der Umgebung`);
}

async function fetchAllRows<T>(
  load: (
    from: number,
    to: number,
  ) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
): Promise<T[]> {
  const rows: T[] = [];
  const pageSize = 1000;
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await load(from, from + pageSize - 1);
    if (error) throw new Error(error.message);
    const chunk = data ?? [];
    rows.push(...chunk);
    if (chunk.length < pageSize) break;
  }
  return rows;
}

function retryWaitMs(response: Response, attempt: number): number {
  const header = response.headers.get("retry-after")?.trim() ?? "";
  const seconds = Number(header);
  if (Number.isFinite(seconds) && seconds > 0) {
    return Math.min(30_000, Math.ceil(seconds * 1000));
  }
  return Math.min(20_000, 1500 * 2 ** attempt);
}

async function fetchJson(url: string, attempt = 0): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(url, {
      headers: {
        Accept: "application/json",
        "User-Agent": USER_AGENT,
      },
      signal: AbortSignal.timeout(30_000),
    });
  } catch (err) {
    if (attempt + 1 < MAX_FETCH_ATTEMPTS) {
      const wait = Math.min(20_000, 1500 * 2 ** attempt);
      const message = err instanceof Error ? err.message : String(err);
      console.warn(`Netzwerkfehler für ${url}: ${message} · warte ${wait} ms`);
      await sleep(wait);
      return fetchJson(url, attempt + 1);
    }
    throw err;
  }
  if ((response.status === 429 || response.status >= 500) && attempt + 1 < MAX_FETCH_ATTEMPTS) {
    const wait = retryWaitMs(response, attempt);
    console.warn(`HTTP ${response.status} für ${url} · warte ${wait} ms`);
    await sleep(wait);
    return fetchJson(url, attempt + 1);
  }
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} für ${url}`);
  }
  return response.json();
}

function mapLanguage(raw: string | null | undefined): TargetLocale | null {
  const value = (raw ?? "").trim().toLowerCase();
  if (!value) return null;
  if (LANGUAGE_ALIASES[value]) return LANGUAGE_ALIASES[value];
  const base = value.split(/[-_]/)[0] ?? "";
  if (base && LANGUAGE_ALIASES[base]) return LANGUAGE_ALIASES[base];
  return LANGUAGE_ALIASES[value.slice(0, 2)] ?? null;
}

function foldName(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .normalize("NFC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\p{M}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function cleanVernacularName(raw: string, scientificName: string): string[] {
  const base = raw
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!base) return [];

  const candidates = base.includes(",")
    ? base.split(",").map((part) => part.trim())
    : [base];

  const out: string[] = [];
  const seen = new Set<string>();
  const scientificFold = foldName(scientificName);

  for (const candidate of candidates) {
    let name = candidate
      .replace(
        /\s*\((de|en|es|pt|fr|ja|zh|hi|deu|eng|spa|por|fra|jpn|zho|chi|hin)\)\s*$/i,
        "",
      )
      .replace(/\s+/g, " ")
      .trim();
    if (name.length < 2 || name.length > 80) continue;
    if (/^[A-Z][a-z]+ [a-z]+$/.test(name) && foldName(name) === scientificFold) continue;
    if (foldName(name) === scientificFold) continue;
    if (/^\d+$/.test(name)) continue;
    const key = foldName(name);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(name);
  }
  return out;
}

async function ensureVernacularTable(sb: SupabaseClient) {
  const probe = await sb
    .from("vernacular_names")
    .select("id, species_id, name, language_code, is_preferred, created_at")
    .limit(1);
  if (probe.error) {
    throw new Error(
      `Tabelle vernacular_names fehlt oder ist nicht erreichbar: ${probe.error.message}`,
    );
  }
}

async function loadFruitTargets(sb: SupabaseClient): Promise<TargetSpecies[]> {
  const profiles = await fetchAllRows<{ species_id: string }>((from, to) =>
    sb
      .from("species_profiles")
      .select("species_id")
      .contains("used_parts", ["fruit"])
      .order("species_id", { ascending: true })
      .range(from, to),
  );

  const ids = profiles.map((row) => row.species_id);
  const species: TargetSpecies[] = [];
  for (let i = 0; i < ids.length; i += ID_IN_CHUNK) {
    const chunk = ids.slice(i, i + ID_IN_CHUNK);
    const { data, error } = await sb
      .from("species")
      .select("id, scientific_name, is_accepted")
      .in("id", chunk)
      .eq("is_accepted", true);
    if (error) throw new Error(`Arten laden fehlgeschlagen: ${error.message}`);
    for (const row of data ?? []) {
      species.push({
        id: row.id as string,
        scientific_name: row.scientific_name as string,
      });
    }
  }

  species.sort(
    (a, b) =>
      a.scientific_name.localeCompare(b.scientific_name, "en") || a.id.localeCompare(b.id),
  );
  return species;
}

async function loadExistingVernaculars(
  sb: SupabaseClient,
  speciesIds: string[],
): Promise<Map<string, Set<TargetLocale>>> {
  const occupied = new Map<string, Set<TargetLocale>>();
  for (let i = 0; i < speciesIds.length; i += ID_IN_CHUNK) {
    const chunk = speciesIds.slice(i, i + ID_IN_CHUNK);
    const { data, error } = await sb
      .from("vernacular_names")
      .select("species_id, language_code")
      .in("species_id", chunk);
    if (error) throw new Error(`Trivialnamen laden fehlgeschlagen: ${error.message}`);
    for (const row of (data ?? []) as ExistingVernacular[]) {
      const locale = mapLanguage(row.language_code);
      if (!locale) continue;
      const set = occupied.get(row.species_id) ?? new Set<TargetLocale>();
      set.add(locale);
      occupied.set(row.species_id, set);
    }
  }
  return occupied;
}

async function fetchGbifVernaculars(scientificName: string): Promise<NameHit[]> {
  const matchUrl = new URL("https://api.gbif.org/v1/species/match");
  matchUrl.searchParams.set("name", scientificName);
  matchUrl.searchParams.set("rank", "SPECIES");
  const match = (await fetchJson(matchUrl.toString())) as {
    usageKey?: number;
    speciesKey?: number;
    matchType?: string;
    scientificName?: string;
  };
  await sleep(GBIF_SLEEP_MS);

  const taxonKey = match.speciesKey ?? match.usageKey;
  if (!taxonKey || match.matchType === "NONE") return [];

  const hits: NameHit[] = [];
  for (let offset = 0; ; offset += 100) {
    const url = new URL(`https://api.gbif.org/v1/species/${taxonKey}/vernacularNames`);
    url.searchParams.set("limit", "100");
    url.searchParams.set("offset", String(offset));
    const payload = (await fetchJson(url.toString())) as {
      endOfRecords?: boolean;
      results?: {
        vernacularName?: string;
        language?: string;
        preferred?: boolean | null;
      }[];
    };
    await sleep(GBIF_SLEEP_MS);

    for (const row of payload.results ?? []) {
      const language = mapLanguage(row.language);
      if (!language || !row.vernacularName) continue;
      for (const name of cleanVernacularName(row.vernacularName, scientificName)) {
        hits.push({
          name,
          language,
          preferred: row.preferred === true,
          source: "gbif",
        });
      }
    }

    if (payload.endOfRecords === true || (payload.results?.length ?? 0) < 100) break;
  }
  return hits;
}

async function fetchWikidataVernaculars(
  scientificName: string,
  locales: TargetLocale[],
): Promise<NameHit[]> {
  const wikiLangs = [
    ...new Set(locales.flatMap((locale) => WIKI_LANGS_BY_LOCALE[locale])),
  ];
  const langFilter = wikiLangs.map((lang) => JSON.stringify(lang)).join(",");
  const sparql = `
SELECT ?lang ?name WHERE {
  ?item wdt:P225 ${JSON.stringify(scientificName)};
        wdt:P1843 ?name.
  BIND(LANG(?name) AS ?lang)
  FILTER(?lang IN (${langFilter}))
}
LIMIT 80
`.trim();
  const url =
    "https://query.wikidata.org/sparql?format=json&query=" + encodeURIComponent(sparql);
  const payload = (await fetchJson(url)) as {
    results?: {
      bindings?: {
        lang?: { value?: string };
        name?: { value?: string };
      }[];
    };
  };
  await sleep(WIKI_SLEEP_MS);

  const hits: NameHit[] = [];
  for (const row of payload.results?.bindings ?? []) {
    const language = mapLanguage(row.lang?.value);
    const raw = row.name?.value;
    if (!language || !raw) continue;
    for (const name of cleanVernacularName(raw, scientificName)) {
      hits.push({
        name,
        language,
        preferred: false,
        source: "wikidata",
      });
    }
  }
  return hits;
}

function selectNamesForLanguages(
  hits: NameHit[],
  openLanguages: Set<TargetLocale>,
): Map<TargetLocale, NameHit[]> {
  const byLang = new Map<TargetLocale, NameHit[]>();
  for (const language of openLanguages) byLang.set(language, []);

  const seen = new Map<TargetLocale, Set<string>>();
  const preferredFirst = [...hits].sort((a, b) => {
    if (a.preferred !== b.preferred) return a.preferred ? -1 : 1;
    if (a.source !== b.source) return a.source === "gbif" ? -1 : 1;
    return a.name.localeCompare(b.name, "en");
  });

  for (const hit of preferredFirst) {
    if (!openLanguages.has(hit.language)) continue;
    if (!isCjkLocale(hit.language) && containsForeignScript(hit.name)) continue;
    const keys = seen.get(hit.language) ?? new Set<string>();
    const fold = foldName(hit.name);
    if (keys.has(fold)) continue;
    keys.add(fold);
    seen.set(hit.language, keys);
    const list = byLang.get(hit.language) ?? [];
    if (list.length >= MAX_NAMES_PER_LANGUAGE) continue;
    list.push(hit);
    byLang.set(hit.language, list);
  }
  return byLang;
}

async function insertVernaculars(
  sb: SupabaseClient,
  speciesId: string,
  byLang: Map<TargetLocale, NameHit[]>,
) {
  const rows: {
    species_id: string;
    name: string;
    language_code: TargetLocale;
    is_preferred: boolean;
  }[] = [];

  for (const [language, hits] of byLang) {
    hits.forEach((hit, index) => {
      rows.push({
        species_id: speciesId,
        name: hit.name,
        language_code: language,
        is_preferred: index === 0,
      });
    });
  }
  if (rows.length === 0) return 0;

  const { error } = await sb.from("vernacular_names").insert(rows);
  if (error) {
    // Unique (species_id, language_code, name): bei Parallelität/Rennen überspringen.
    if (/duplicate|unique/i.test(error.message)) {
      let inserted = 0;
      for (const row of rows) {
        const single = await sb.from("vernacular_names").insert(row);
        if (!single.error) inserted += 1;
        else if (!/duplicate|unique/i.test(single.error.message)) {
          throw new Error(single.error.message);
        }
      }
      return inserted;
    }
    throw new Error(error.message);
  }
  return rows.length;
}

async function main() {
  loadEnvFiles();
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    printHelp();
    return;
  }

  const sb = createClient(
    requireEnv(["SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_URL"]),
    requireEnv(["SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_SECRET_KEY"]),
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  await ensureVernacularTable(sb);

  const targets = await loadFruitTargets(sb);
  const batch = targets.slice(options.offset, options.offset + options.limit);
  const occupied = await loadExistingVernaculars(
    sb,
    batch.map((row) => row.id),
  );
  const targetLocales = options.locales;

  console.log(
    `Vernacular · ${batch.length} von ${targets.length} Fruchtarten` +
      ` · Offset ${options.offset}` +
      ` · Sprachen ${targetLocales.join(",")}` +
      `${options.dryRun ? " · dry-run" : ""}`,
  );

  let speciesWithInserts = 0;
  let namesQueued = 0;
  let skippedFull = 0;
  let empty = 0;
  let failed = 0;

  for (const species of batch) {
    try {
      const occupiedLangs = occupied.get(species.id) ?? new Set<TargetLocale>();
      const openLanguages = new Set(
        targetLocales.filter((locale) => !occupiedLangs.has(locale)),
      );
      if (openLanguages.size === 0) {
        skippedFull += 1;
        console.log(`— ${species.scientific_name}: alle Zielsprachen bereits belegt`);
        continue;
      }

      let hits = await fetchGbifVernaculars(species.scientific_name);
      const covered = new Set(hits.map((hit) => hit.language));
      const missingAfterGbif = [...openLanguages].filter((locale) => !covered.has(locale));
      if (missingAfterGbif.length > 0) {
        try {
          hits = [
            ...hits,
            ...(await fetchWikidataVernaculars(species.scientific_name, [
              ...openLanguages,
            ])),
          ];
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          console.warn(`Wikidata · ${species.scientific_name} · ${message}`);
        }
      }

      const leaked = hits.filter(
        (hit) => !isCjkLocale(hit.language) && containsForeignScript(hit.name),
      );
      reportScriptLeaks(
        leaked.map((hit) => ({
          speciesId: species.id,
          field: `vernacular_names.${hit.language}`,
          locale: hit.language,
          sample: hit.name,
        })),
        { block: options.blockScriptLeaks, label: "script-guard" },
      );
      const selected = selectNamesForLanguages(hits, openLanguages);
      const nonempty = [...selected.entries()].filter(([, list]) => list.length > 0);
      if (nonempty.length === 0) {
        empty += 1;
        console.log(
          `— ${species.scientific_name}: keine neuen Namen für ${[...openLanguages].join(",")}`,
        );
        continue;
      }

      const preview = nonempty
        .map(([lang, list]) => `${lang}:${list.map((hit) => hit.name).join(" / ")}`)
        .join(" · ");
      console.log(
        `${options.dryRun ? "würde schreiben" : "schreiben"} · ${species.scientific_name} · ${preview}`,
      );

      if (!options.dryRun) {
        const inserted = await insertVernaculars(sb, species.id, selected);
        namesQueued += inserted;
      } else {
        namesQueued += nonempty.reduce((sum, [, list]) => sum + list.length, 0);
      }
      speciesWithInserts += 1;
    } catch (err) {
      failed += 1;
      const message = err instanceof Error ? err.message : String(err);
      console.error(`fehler · ${species.scientific_name} · ${message}`);
    }
  }

  console.log(
    `fertig · arten ${speciesWithInserts} · namen ${namesQueued}` +
      ` · schon belegt ${skippedFull} · ohne treffer ${empty} · fehler ${failed}` +
      `${options.dryRun ? " · dry-run" : ""}`,
  );
  if (failed > 0) process.exitCode = 1;
}

main().catch((err) => {
  const message = err instanceof Error ? err.message : String(err);
  console.error(message);
  process.exitCode = 1;
});
