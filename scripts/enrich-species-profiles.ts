/**
 * Batch-KI-Enrichment für species_profiles.
 * Zielgruppe: akzeptierte Arten mit used_parts inkl. fruit.
 * Erzeugt Entwürfe für unvollständige Profile und markiert sie zum Review.
 * Bestehende Texte und Bewertungen bleiben unangetastet, außer bei --upgrade-model.
 * curated_by_team = true wird niemals überschrieben.
 *
 *   npx tsx scripts/enrich-species-profiles.ts --dry-run --limit 10 --offset 0 --locales de
 *   npx tsx scripts/enrich-species-profiles.ts --dry-run --species "Plinia edulis" --locales de
 *   npx tsx scripts/enrich-species-profiles.ts --limit 50 --offset 0 --locales de --model gpt-4o
 *   npx tsx scripts/enrich-species-profiles.ts --upgrade-model --limit 50 --offset 0 --locales de
 *
 * Env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY,
 *      OPENAI_API_KEY oder XAI_API_KEY / GROQ_API_KEY / OPENROUTER_API_KEY
 */

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  detectScriptLeaks,
  guardRecordTexts,
  reportScriptLeaks,
} from "../src/lib/script-guard";

const DEFAULT_LIMIT = 50;
const DEFAULT_OPENAI_MODEL = "gpt-4o";
const AI_SLEEP_MS = 700;
const MAX_FETCH_ATTEMPTS = 6;
const ID_IN_CHUNK = 50;
const FETCH_TIMEOUT_MS = 90_000;
const GENERIC_TEXT_PATTERNS = [
  /in salaten oder als snack/i,
  /in salaten oder als beilage/i,
  /vor dem verzehr gründlich waschen\.?$/i,
];
const USER_AGENT = "Fruitimap/0.1 (species-profile enrichment; educational catalog)";

const TARGET_FIELDS = [
  "fresh_rating",
  "processed_rating",
  "best_use",
  "prep_tip",
  "flavor_notes",
  "pairings_notes",
  "pollination_notes",
  "care_notes",
] as const;

const SUPPORTED_LOCALES = ["de", "en"] as const;
type TargetLocale = (typeof SUPPORTED_LOCALES)[number];
const DEFAULT_LOCALE: TargetLocale = "de";

type CliOptions = {
  limit: number;
  offset: number;
  dryRun: boolean;
  help: boolean;
  locale: TargetLocale;
  model: string | null;
  speciesNames: string[];
  upgradeModel: boolean;
  blockScriptLeaks: boolean;
};

type SpeciesRow = {
  id: string;
  scientific_name: string;
  authorship: string | null;
  description: string | null;
  genus_id: string;
};

type ProfileRow = {
  species_id: string;
  tastes: string[] | null;
  uses: string[] | null;
  used_parts: string[] | null;
  unique_feature: string | null;
  curated_by_team?: boolean | null;
  fresh_rating?: number | null;
  processed_rating?: number | null;
  best_use?: string | null;
  prep_tip?: string | null;
  flavor_notes?: string | null;
  best_use_en?: string | null;
  prep_tip_en?: string | null;
  flavor_notes_en?: string | null;
  pairings_notes?: string | null;
  years_to_fruit?: number | null;
  pollination_notes?: string | null;
  self_fertile?: boolean | null;
  care_notes?: string | null;
  needs_review?: boolean | null;
  review_status?: string | null;
  enrichment_source?: string | null;
};

type VernacularRow = {
  species_id: string;
  name: string;
  language_code: string;
  is_preferred: boolean;
};

type GenusRow = {
  id: string;
  scientific_name: string;
  family_id: string;
};

type FamilyRow = {
  id: string;
  scientific_name: string;
  name_de: string | null;
};

type EnrichmentDraft = {
  fresh_rating: number;
  processed_rating: number;
  best_use: string;
  prep_tip: string;
  flavor_notes: string;
  pairings_notes: string;
  years_to_fruit: number | null;
  pollination_notes: string;
  self_fertile: boolean | null;
  care_notes: string;
};

type SchemaCaps = {
  curatedByTeam: boolean;
  freshRating: boolean;
  processedRating: boolean;
  bestUse: boolean;
  prepTip: boolean;
  flavorNotes: boolean;
  bestUseEn: boolean;
  prepTipEn: boolean;
  flavorNotesEn: boolean;
  pairingsNotes: boolean;
  yearsToFruit: boolean;
  pollinationNotes: boolean;
  selfFertile: boolean;
  careNotes: boolean;
  needsReview: boolean;
  reviewStatus: boolean;
  enrichmentSource: boolean;
};

type AiConfig = {
  apiKey: string;
  baseUrl: string;
  model: string;
  provider: string;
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

function parseLocale(raw: string): TargetLocale {
  const parts = raw
    .split(",")
    .map((part) => part.trim().toLowerCase())
    .filter(Boolean);
  if (parts.length !== 1) {
    throw new Error("--locales braucht genau eine Sprache: de oder en");
  }
  const locale = parts[0];
  if (locale !== "de" && locale !== "en") {
    throw new Error(`--locales enthält unbekannte Sprache "${raw.trim()}". Erlaubt: de, en`);
  }
  return locale;
}

function parseArgs(argv: string[]): CliOptions {
  let limit = DEFAULT_LIMIT;
  let offset = 0;
  let dryRun = false;
  let help = false;
  let locale: TargetLocale = DEFAULT_LOCALE;
  let model: string | null = null;
  let upgradeModel = false;
  let blockScriptLeaks = false;
  const speciesNames: string[] = [];
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = argv[i + 1];
    if (arg === "--help" || arg === "-h") {
      help = true;
    } else if (arg === "--dry-run") {
      dryRun = true;
    } else if (arg === "--block-script-leaks") {
      blockScriptLeaks = true;
    } else if (arg === "--upgrade-model") {
      upgradeModel = true;
    } else if (arg === "--limit" && next) {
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
      locale = parseLocale(next);
      i += 1;
    } else if (arg.startsWith("--locales=")) {
      locale = parseLocale(arg.slice("--locales=".length));
    } else if (arg === "--model" && next) {
      model = next.trim();
      i += 1;
    } else if (arg.startsWith("--model=")) {
      model = arg.slice("--model=".length).trim();
    } else if (arg === "--species" && next) {
      speciesNames.push(
        ...next
          .split(",")
          .map((name) => name.trim())
          .filter(Boolean),
      );
      i += 1;
    } else if (arg.startsWith("--species=")) {
      speciesNames.push(
        ...arg
          .slice("--species=".length)
          .split(",")
          .map((name) => name.trim())
          .filter(Boolean),
      );
    } else {
      throw new Error(`Unbekanntes Argument: ${arg}`);
    }
  }
  if (model !== null && !model) {
    throw new Error("--model braucht einen Modellnamen");
  }
  if (!Number.isInteger(limit) || limit < 1) {
    throw new Error("--limit muss eine ganze Zahl >= 1 sein");
  }
  if (!Number.isInteger(offset) || offset < 0) {
    throw new Error("--offset muss eine ganze Zahl >= 0 sein");
  }
  return { limit, offset, dryRun, help, locale, model, speciesNames, upgradeModel, blockScriptLeaks };
}

function printHelp() {
  console.log(`Batch-KI-Enrichment für Fruchtprofile

  npx tsx scripts/enrich-species-profiles.ts --dry-run --limit 10 --offset 0 --locales de
  npx tsx scripts/enrich-species-profiles.ts --dry-run --species "Plinia edulis,Abelmoschus esculentus" --locales de
  npx tsx scripts/enrich-species-profiles.ts --limit 50 --offset 0 --locales de --model gpt-4o
  npx tsx scripts/enrich-species-profiles.ts --upgrade-model --limit 50 --offset 0 --locales de

  --limit          Anzahl Fruchtarten (Standard: 50)
  --offset         Start in der Fruchtarten-Liste, sortiert nach scientific_name
  --species        Kommagetrennte scientific_name-Werte für einen gezielten Lauf
  --locales        Zielsprache: de (Standard) oder en
  --model          Modellname; sonst OPENAI_MODEL bzw. Default gpt-4o
  --upgrade-model  gpt-4o-mini-Entwürfe und fehlende Kulturfelder neu erzeugen
  --dry-run        Nur Terminal-Ausgabe, kein Schreibzugriff
  --block-script-leaks  Bricht ab, wenn Nicht-CJK-Texte CJK-Zeichen enthalten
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

function optionalEnv(name: string): string | null {
  const value = process.env[name]?.trim();
  return value ? value : null;
}

function resolveAiConfig(modelOverride?: string | null): AiConfig {
  const openaiKey = optionalEnv("OPENAI_API_KEY");
  if (openaiKey) {
    return {
      apiKey: openaiKey,
      baseUrl: (optionalEnv("OPENAI_BASE_URL") ?? "https://api.openai.com/v1").replace(/\/$/, ""),
      model: modelOverride ?? optionalEnv("OPENAI_MODEL") ?? DEFAULT_OPENAI_MODEL,
      provider: "openai",
    };
  }
  const xaiKey = optionalEnv("XAI_API_KEY");
  if (xaiKey) {
    return {
      apiKey: xaiKey,
      baseUrl: (optionalEnv("XAI_BASE_URL") ?? "https://api.x.ai/v1").replace(/\/$/, ""),
      model: modelOverride ?? optionalEnv("XAI_MODEL") ?? "grok-2-latest",
      provider: "xai",
    };
  }
  const groqKey = optionalEnv("GROQ_API_KEY");
  if (groqKey) {
    return {
      apiKey: groqKey,
      baseUrl: (optionalEnv("GROQ_BASE_URL") ?? "https://api.groq.com/openai/v1").replace(/\/$/, ""),
      model: modelOverride ?? optionalEnv("GROQ_MODEL") ?? "llama-3.3-70b-versatile",
      provider: "groq",
    };
  }
  const openrouterKey = optionalEnv("OPENROUTER_API_KEY");
  if (openrouterKey) {
    return {
      apiKey: openrouterKey,
      baseUrl: (optionalEnv("OPENROUTER_BASE_URL") ?? "https://openrouter.ai/api/v1").replace(/\/$/, ""),
      model: modelOverride ?? optionalEnv("OPENROUTER_MODEL") ?? "openai/gpt-4o",
      provider: "openrouter",
    };
  }
  throw new Error(
    "Kein KI-Schlüssel gefunden. Setze OPENAI_API_KEY, XAI_API_KEY, GROQ_API_KEY oder OPENROUTER_API_KEY.",
  );
}

function retryWaitMs(response: Response, attempt: number): number {
  const retryAfter = response.headers.get("retry-after");
  if (retryAfter) {
    const seconds = Number(retryAfter);
    if (Number.isFinite(seconds) && seconds > 0) {
      return Math.min(60_000, Math.ceil(seconds * 1000));
    }
    const dateMs = Date.parse(retryAfter);
    if (Number.isFinite(dateMs)) {
      return Math.min(60_000, Math.max(1000, dateMs - Date.now()));
    }
  }
  return Math.min(30_000, 2000 * 2 ** attempt);
}

async function fetchWithRetry(
  url: string,
  init: RequestInit,
  attempt = 0,
): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
  } catch (err) {
    if (attempt + 1 < MAX_FETCH_ATTEMPTS) {
      const wait = Math.min(30_000, 2000 * 2 ** attempt);
      const message = err instanceof Error ? err.message : String(err);
      console.warn(`Netzwerkfehler für ${url}: ${message} · warte ${wait} ms`);
      await sleep(wait);
      return fetchWithRetry(url, init, attempt + 1);
    }
    throw err;
  }
  if (response.status === 429 && attempt + 1 < MAX_FETCH_ATTEMPTS) {
    const wait = retryWaitMs(response, attempt);
    console.warn(`HTTP 429 für ${url} · warte ${wait} ms`);
    await sleep(wait);
    return fetchWithRetry(url, init, attempt + 1);
  }
  return response;
}

async function columnExists(
  sb: SupabaseClient,
  column: string,
): Promise<boolean> {
  const { error } = await sb.from("species_profiles").select(column).limit(1);
  return !error;
}

async function detectSchema(sb: SupabaseClient): Promise<SchemaCaps> {
  const [
    curatedByTeam,
    freshRating,
    processedRating,
    bestUse,
    prepTip,
    flavorNotes,
    bestUseEn,
    prepTipEn,
    flavorNotesEn,
    pairingsNotes,
    yearsToFruit,
    pollinationNotes,
    selfFertile,
    careNotes,
    needsReview,
    reviewStatus,
    enrichmentSource,
  ] = await Promise.all([
    columnExists(sb, "curated_by_team"),
    columnExists(sb, "fresh_rating"),
    columnExists(sb, "processed_rating"),
    columnExists(sb, "best_use"),
    columnExists(sb, "prep_tip"),
    columnExists(sb, "flavor_notes"),
    columnExists(sb, "best_use_en"),
    columnExists(sb, "prep_tip_en"),
    columnExists(sb, "flavor_notes_en"),
    columnExists(sb, "pairings_notes"),
    columnExists(sb, "years_to_fruit"),
    columnExists(sb, "pollination_notes"),
    columnExists(sb, "self_fertile"),
    columnExists(sb, "care_notes"),
    columnExists(sb, "needs_review"),
    columnExists(sb, "review_status"),
    columnExists(sb, "enrichment_source"),
  ]);
  return {
    curatedByTeam,
    freshRating,
    processedRating,
    bestUse,
    prepTip,
    flavorNotes,
    bestUseEn,
    prepTipEn,
    flavorNotesEn,
    pairingsNotes,
    yearsToFruit,
    pollinationNotes,
    selfFertile,
    careNotes,
    needsReview,
    reviewStatus,
    enrichmentSource,
  };
}

function missingWriteColumns(schema: SchemaCaps, locale: TargetLocale): string[] {
  const missing: string[] = [];
  if (!schema.curatedByTeam) missing.push("curated_by_team");
  if (!schema.freshRating) missing.push("fresh_rating");
  if (!schema.processedRating) missing.push("processed_rating");
  if (locale === "de") {
    if (!schema.bestUse) missing.push("best_use");
    if (!schema.prepTip) missing.push("prep_tip");
    if (!schema.flavorNotes) missing.push("flavor_notes");
  } else {
    if (!schema.bestUseEn) missing.push("best_use_en");
    if (!schema.prepTipEn) missing.push("prep_tip_en");
    if (!schema.flavorNotesEn) missing.push("flavor_notes_en");
  }
  if (!schema.pairingsNotes) missing.push("pairings_notes");
  if (!schema.yearsToFruit) missing.push("years_to_fruit");
  if (!schema.pollinationNotes) missing.push("pollination_notes");
  if (!schema.selfFertile) missing.push("self_fertile");
  if (!schema.careNotes) missing.push("care_notes");
  if (!schema.needsReview) missing.push("needs_review");
  if (!schema.enrichmentSource) missing.push("enrichment_source");
  return missing;
}

function profileSelect(schema: SchemaCaps): string {
  const fields = ["species_id", "tastes", "uses", "used_parts", "unique_feature"];
  if (schema.curatedByTeam) fields.push("curated_by_team");
  if (schema.freshRating) fields.push("fresh_rating");
  if (schema.processedRating) fields.push("processed_rating");
  if (schema.bestUse) fields.push("best_use");
  if (schema.prepTip) fields.push("prep_tip");
  if (schema.flavorNotes) fields.push("flavor_notes");
  if (schema.bestUseEn) fields.push("best_use_en");
  if (schema.prepTipEn) fields.push("prep_tip_en");
  if (schema.flavorNotesEn) fields.push("flavor_notes_en");
  if (schema.pairingsNotes) fields.push("pairings_notes");
  if (schema.yearsToFruit) fields.push("years_to_fruit");
  if (schema.pollinationNotes) fields.push("pollination_notes");
  if (schema.selfFertile) fields.push("self_fertile");
  if (schema.careNotes) fields.push("care_notes");
  if (schema.needsReview) fields.push("needs_review");
  if (schema.reviewStatus) fields.push("review_status");
  if (schema.enrichmentSource) fields.push("enrichment_source");
  return fields.join(", ");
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

async function loadInChunks<T>(
  ids: string[],
  load: (chunk: string[]) => Promise<T[]>,
): Promise<T[]> {
  const rows: T[] = [];
  for (let i = 0; i < ids.length; i += ID_IN_CHUNK) {
    rows.push(...(await load(ids.slice(i, i + ID_IN_CHUNK))));
  }
  return rows;
}

function hasText(value: string | null | undefined): boolean {
  return Boolean(value && value.trim());
}

function hasRating(value: number | null | undefined): boolean {
  return typeof value === "number" && Number.isFinite(value);
}

function hasYearsToFruit(value: number | null | undefined): boolean {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 40;
}

function hasSelfFertile(value: boolean | null | undefined): boolean {
  return typeof value === "boolean";
}

function isMiniSource(source: string | null | undefined): boolean {
  return Boolean(source && source.includes("gpt-4o-mini"));
}

function missingCultureFields(profile: ProfileRow | undefined, schema: SchemaCaps): boolean {
  if (!profile) return true;
  if (schema.pairingsNotes && !hasText(profile.pairings_notes)) return true;
  if (schema.pollinationNotes && !hasText(profile.pollination_notes)) return true;
  if (schema.careNotes && !hasText(profile.care_notes)) return true;
  return false;
}

function shouldUpgradeProfile(
  profile: ProfileRow | undefined,
  schema: SchemaCaps,
  upgradeModel: boolean,
): boolean {
  if (!upgradeModel || !profile || profile.curated_by_team === true) return false;
  return isMiniSource(profile.enrichment_source) || missingCultureFields(profile, schema);
}

function localeTexts(profile: ProfileRow | undefined, locale: TargetLocale) {
  if (locale === "en") {
    return {
      best_use: profile?.best_use_en,
      prep_tip: profile?.prep_tip_en,
      flavor_notes: profile?.flavor_notes_en,
    };
  }
  return {
    best_use: profile?.best_use,
    prep_tip: profile?.prep_tip,
    flavor_notes: profile?.flavor_notes,
  };
}

function isCompleteProfile(
  profile: ProfileRow | undefined,
  schema: SchemaCaps,
  locale: TargetLocale,
): boolean {
  if (!profile) return false;
  if (schema.freshRating && !hasRating(profile.fresh_rating)) return false;
  if (schema.processedRating && !hasRating(profile.processed_rating)) return false;
  const texts = localeTexts(profile, locale);
  if (!hasText(texts.best_use) || !hasText(texts.prep_tip) || !hasText(texts.flavor_notes)) {
    return false;
  }
  if (schema.pairingsNotes && !hasText(profile.pairings_notes)) return false;
  if (schema.pollinationNotes && !hasText(profile.pollination_notes)) return false;
  if (schema.careNotes && !hasText(profile.care_notes)) return false;
  if (
    schema.yearsToFruit &&
    profile.years_to_fruit != null &&
    !hasYearsToFruit(profile.years_to_fruit)
  ) {
    return false;
  }
  return TARGET_FIELDS.every((field) => {
    if (field === "fresh_rating") return schema.freshRating;
    if (field === "processed_rating") return schema.processedRating;
    if (field === "pairings_notes") return schema.pairingsNotes;
    if (field === "pollination_notes") return schema.pollinationNotes;
    if (field === "care_notes") return schema.careNotes;
    if (locale === "en") {
      if (field === "best_use") return schema.bestUseEn;
      if (field === "prep_tip") return schema.prepTipEn;
      return schema.flavorNotesEn;
    }
    if (field === "best_use") return schema.bestUse;
    if (field === "prep_tip") return schema.prepTip;
    return schema.flavorNotes;
  });
}

function clampYearsToFruit(value: unknown): number | null {
  if (value == null || value === "") return null;
  const numeric = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(numeric)) return null;
  const rounded = Math.round(numeric);
  if (rounded < 0 || rounded > 40) return null;
  return rounded;
}

function parseSelfFertile(value: unknown): boolean | null {
  if (value === true || value === false) return value;
  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    if (normalized === "true" || normalized === "ja" || normalized === "yes") return true;
    if (normalized === "false" || normalized === "nein" || normalized === "no") return false;
  }
  return null;
}

function clampRating(value: unknown): number | null {
  const numeric = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(numeric)) return null;
  const rounded = Math.round(numeric);
  if (rounded < 1 || rounded > 5) return null;
  return rounded;
}

function cleanProfileText(value: unknown, maxLen: number): string | null {
  if (typeof value !== "string") return null;
  const text = value.replace(/\s+/g, " ").trim();
  if (!text) return null;
  return text.slice(0, maxLen);
}

function parseDraft(payload: unknown): EnrichmentDraft {
  if (!payload || typeof payload !== "object") {
    throw new Error("KI-Antwort ist kein JSON-Objekt");
  }
  const row = payload as Record<string, unknown>;
  const fresh = clampRating(row.fresh_rating);
  const processed = clampRating(row.processed_rating);
  const bestUse = cleanProfileText(row.best_use, 1400);
  const prepTip = cleanProfileText(row.prep_tip, 1200);
  const flavorNotes = cleanProfileText(row.flavor_notes, 2000);
  const pairingsNotes = cleanProfileText(row.pairings_notes, 1400);
  const pollinationNotes = cleanProfileText(row.pollination_notes, 1400);
  const careNotes = cleanProfileText(row.care_notes, 2000);
  if (
    fresh == null ||
    processed == null ||
    !bestUse ||
    !prepTip ||
    !flavorNotes ||
    !pairingsNotes ||
    !pollinationNotes ||
    !careNotes
  ) {
    const missing: string[] = [];
    if (fresh == null) missing.push("fresh_rating");
    if (processed == null) missing.push("processed_rating");
    if (!bestUse) missing.push("best_use");
    if (!prepTip) missing.push("prep_tip");
    if (!flavorNotes) missing.push("flavor_notes");
    if (!pairingsNotes) missing.push("pairings_notes");
    if (!pollinationNotes) missing.push("pollination_notes");
    if (!careNotes) missing.push("care_notes");
    throw new Error(
      `KI-Antwort unvollständig oder außerhalb der Skala 1-5: ${missing.join(", ")}`,
    );
  }
  return {
    fresh_rating: fresh,
    processed_rating: processed,
    best_use: bestUse,
    prep_tip: prepTip,
    flavor_notes: flavorNotes,
    pairings_notes: pairingsNotes,
    years_to_fruit: clampYearsToFruit(row.years_to_fruit),
    pollination_notes: pollinationNotes,
    self_fertile: parseSelfFertile(row.self_fertile),
    care_notes: careNotes,
  };
}

function extractJsonObject(text: string): unknown {
  const trimmed = text.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start >= 0 && end > start) {
      return JSON.parse(trimmed.slice(start, end + 1));
    }
    throw new Error("KI-Antwort enthält kein JSON");
  }
}

function mergeDraft(
  profile: ProfileRow | undefined,
  draft: EnrichmentDraft,
  locale: TargetLocale,
  upgrade: boolean,
): EnrichmentDraft {
  const texts = localeTexts(profile, locale);
  const keepExisting = !upgrade;
  return {
    fresh_rating:
      keepExisting && hasRating(profile?.fresh_rating)
        ? Number(profile?.fresh_rating)
        : draft.fresh_rating,
    processed_rating:
      keepExisting && hasRating(profile?.processed_rating)
        ? Number(profile?.processed_rating)
        : draft.processed_rating,
    best_use:
      keepExisting && hasText(texts.best_use) ? String(texts.best_use).trim() : draft.best_use,
    prep_tip:
      keepExisting && hasText(texts.prep_tip) ? String(texts.prep_tip).trim() : draft.prep_tip,
    flavor_notes:
      keepExisting && hasText(texts.flavor_notes)
        ? String(texts.flavor_notes).trim()
        : draft.flavor_notes,
    pairings_notes:
      keepExisting && hasText(profile?.pairings_notes)
        ? String(profile?.pairings_notes).trim()
        : draft.pairings_notes,
    years_to_fruit:
      keepExisting && hasYearsToFruit(profile?.years_to_fruit)
        ? Number(profile?.years_to_fruit)
        : draft.years_to_fruit,
    pollination_notes:
      keepExisting && hasText(profile?.pollination_notes)
        ? String(profile?.pollination_notes).trim()
        : draft.pollination_notes,
    self_fertile:
      keepExisting && hasSelfFertile(profile?.self_fertile)
        ? Boolean(profile?.self_fertile)
        : draft.self_fertile,
    care_notes:
      keepExisting && hasText(profile?.care_notes)
        ? String(profile?.care_notes).trim()
        : draft.care_notes,
  };
}

function buildWritePayload(
  speciesId: string,
  profile: ProfileRow | undefined,
  draft: EnrichmentDraft,
  schema: SchemaCaps,
  ai: AiConfig,
  locale: TargetLocale,
  upgrade: boolean,
): Record<string, unknown> {
  const payload: Record<string, unknown> = { species_id: speciesId };
  const texts = localeTexts(profile, locale);
  if (schema.freshRating && (upgrade || !hasRating(profile?.fresh_rating))) {
    payload.fresh_rating = draft.fresh_rating;
  }
  if (schema.processedRating && (upgrade || !hasRating(profile?.processed_rating))) {
    payload.processed_rating = draft.processed_rating;
  }
  if (locale === "de") {
    if (schema.bestUse && (upgrade || !hasText(texts.best_use))) payload.best_use = draft.best_use;
    if (schema.prepTip && (upgrade || !hasText(texts.prep_tip))) payload.prep_tip = draft.prep_tip;
    if (schema.flavorNotes && (upgrade || !hasText(texts.flavor_notes))) {
      payload.flavor_notes = draft.flavor_notes;
    }
  } else {
    if (schema.bestUseEn && (upgrade || !hasText(texts.best_use))) {
      payload.best_use_en = draft.best_use;
    }
    if (schema.prepTipEn && (upgrade || !hasText(texts.prep_tip))) {
      payload.prep_tip_en = draft.prep_tip;
    }
    if (schema.flavorNotesEn && (upgrade || !hasText(texts.flavor_notes))) {
      payload.flavor_notes_en = draft.flavor_notes;
    }
  }
  if (schema.pairingsNotes && (upgrade || !hasText(profile?.pairings_notes))) {
    payload.pairings_notes = draft.pairings_notes;
  }
  if (schema.yearsToFruit && (upgrade || !hasYearsToFruit(profile?.years_to_fruit))) {
    payload.years_to_fruit = draft.years_to_fruit;
  }
  if (schema.pollinationNotes && (upgrade || !hasText(profile?.pollination_notes))) {
    payload.pollination_notes = draft.pollination_notes;
  }
  if (schema.selfFertile && (upgrade || !hasSelfFertile(profile?.self_fertile))) {
    payload.self_fertile = draft.self_fertile;
  }
  if (schema.careNotes && (upgrade || !hasText(profile?.care_notes))) {
    payload.care_notes = draft.care_notes;
  }
  if (schema.needsReview) payload.needs_review = true;
  if (schema.reviewStatus) payload.review_status = "needs_review";
  if (schema.enrichmentSource) {
    payload.enrichment_source = `ai:${ai.provider}:${ai.model}:${locale}`;
  }
  return payload;
}

function looksGeneric(draft: EnrichmentDraft): boolean {
  const blob = `${draft.best_use} ${draft.prep_tip} ${draft.flavor_notes} ${draft.pairings_notes} ${draft.pollination_notes} ${draft.care_notes}`;
  return GENERIC_TEXT_PATTERNS.some((pattern) => pattern.test(blob));
}

function buildPromptMessages(
  locale: TargetLocale,
  context: Record<string, unknown>,
  retryHint?: string,
) {
  const german = locale === "de";
  return [
    {
      role: "system",
      content: german
        ? "Du schreibst Einträge für ein hochwertiges Frucht-Lexikon. Antworte nur mit JSON. " +
          "fresh_rating und processed_rating sind immer ganze Zahlen von 1 bis 5, auch wenn andere Details unsicher sind. " +
          "Bei unsicherer Essbarkeit eher niedrig bewerten und die Unsicherheit in den Texten kennzeichnen. " +
          "best_use, prep_tip, flavor_notes, pairings_notes, pollination_notes und care_notes formulierst du auf Deutsch, ausführlich, konkret und gut lesbar. " +
          "years_to_fruit ist eine ganze Zahl von 0 bis 40 oder null. self_fertile ist true, false oder null. " +
          "Keine generischen Platzhalter wie „In Salaten oder als Snack“ oder „In Salaten oder als Beilage“. " +
          "Wenn zu einer seltenen Art keine gesicherten Details bekannt sind, kennzeichne das ehrlich und knapp statt zu raten. " +
          "Erfinde keine Geschmacks-, Pairing-, Bestäubungs- oder Pflegeangaben. " +
          "Setze years_to_fruit und self_fertile auf null, wenn der Wert nicht gesichert ist. " +
          "Keine erfundenen Studien, keine medizinischen Heilversprechen."
        : "You write entries for a high-quality fruit encyclopedia. Reply only with JSON. " +
          "fresh_rating and processed_rating are always integers from 1 to 5, even if other details are uncertain. " +
          "If edibility is uncertain, rate low and mark the uncertainty in the texts. " +
          "Write best_use, prep_tip, flavor_notes, pairings_notes, pollination_notes and care_notes in English, detailed, concrete and readable. " +
          "years_to_fruit is an integer from 0 to 40 or null. self_fertile is true, false or null. " +
          "No generic placeholders such as “in salads or as a snack”. " +
          "If reliable details are unknown for a rare species, say so briefly instead of guessing. " +
          "Do not invent taste, pairing, pollination or care details. " +
          "Set years_to_fruit and self_fertile to null when the value is not reliable. " +
          "No invented studies, no medical cure claims.",
    },
    {
      role: "user",
      content: JSON.stringify({
        task: german
          ? "Erzeuge einen Review-Entwurf für das Fruchtprofil. 1 = kaum geeignet, 5 = sehr gut geeignet."
          : "Create a review draft for the fruit profile. 1 = barely suitable, 5 = very suitable.",
        style: german
          ? "Schreibe wie ein sorgfältiges Fruchtlexikon: konkret, sensorisch, ohne Werbesprache."
          : "Write like a careful fruit encyclopedia: concrete, sensory, without marketing language.",
        fields: german
          ? {
              fresh_rating: "Eignung zum Frischverzehr, 1 bis 5",
              processed_rating: "Eignung zur Verarbeitung, 1 bis 5",
              flavor_notes:
                "3 bis 5 Sätze. Beschreibe Geschmack und Konsistenz konkret und möglichst getrennt nach Fruchtfleisch (Saftigkeit, Textur, Süße/Säure, Aromavergleiche), Schale (essbar? Geschmack/Aroma?) und Kernen/Samen (Größe/Anzahl, nicht mitessen oder giftig).",
              best_use:
                "2 bis 4 Sätze. Konkrete kulinarische Verwendung: Rohverzehr wie genau, Säfte/Getränke, Verarbeitung, ggf. regionale Klassiker. Hinweis zur Haltbarkeit oder Verderblichkeit nach der Ernte, wenn relevant.",
              prep_tip:
                "2 bis 3 Sätze. Konkrete Zubereitung oder Vorbereitung: Schälen, Entkernen, Reifegrad erkennen, Verarbeitungstipps. Bei nicht essbaren oder giftigen Arten eine klare Sicherheits- und Giftwarnung.",
              pairings_notes:
                "2 bis 4 Sätze. Konkrete Kochecke und Pairings: passende Früchte, Kräuter, Gewürze, Getränke oder Gerichte. Keine austauschbaren Floskeln.",
              years_to_fruit:
                "Ganze Zahl 0 bis 40 für die typischen Jahre bis zur ersten Frucht, sonst null.",
              pollination_notes:
                "2 bis 4 Sätze zu Bestäubung, Selbstfruchtbarkeit, Befruchtern und relevanten Blüh-/Fruchtbedingungen. Unbekanntes ehrlich benennen.",
              self_fertile:
                "true oder false nur wenn gesichert, sonst null.",
              care_notes:
                "3 bis 5 Sätze zu Standort, Wasser, Boden, Schnitt, Frost und Haltung. Unbekannte Details nicht erfinden.",
            }
          : {
              fresh_rating: "suitability for fresh eating, 1 to 5",
              processed_rating: "suitability for processing, 1 to 5",
              flavor_notes:
                "3 to 5 sentences. Describe taste and texture separately for pulp, skin and seeds where relevant.",
              best_use:
                "2 to 4 sentences. Concrete culinary uses and post-harvest keeping quality if relevant.",
              prep_tip:
                "2 to 3 sentences. Concrete preparation, ripeness cues, or a clear toxicity warning.",
              pairings_notes: "2 to 4 sentences with concrete culinary pairings.",
              years_to_fruit: "Integer 0 to 40, or null if unknown.",
              pollination_notes: "2 to 4 sentences on pollination; say so if unknown.",
              self_fertile: "true or false only if reliable, otherwise null.",
              care_notes: "3 to 5 sentences on cultivation and care; do not invent details.",
            },
        rules: german
          ? [
              "Nenne die Art beim Namen, wenn das den Text klarer macht.",
              "Unterscheide Fruchtfleisch, Schale und Samen, soweit bekannt.",
              "Keine austauschbaren Einzeiler.",
              "Lieber Wissenslücke benennen als unsichere Details erfinden.",
              "Bei seltenen Arten ohne belastbare Angaben Geschmack, Verwendung, Pairings, Bestäubung und Pflege nicht aus Gattungsähnlichkeit ableiten.",
              "Pairings, Bestäubung und Pflege nur mit gesicherten oder klar gekennzeichneten Angaben.",
              "Wenn Pairings, Bestäubung oder Pflege nicht gesichert sind, schreibe das in vollständigen Sätzen statt Felder leer zu lassen.",
              "years_to_fruit und self_fertile nur setzen, wenn der Wert gesichert ist; sonst null.",
            ]
          : [
              "Name the species when it clarifies the entry.",
              "Distinguish pulp, skin and seeds where known.",
              "No interchangeable one-liners.",
              "State knowledge gaps instead of inventing details.",
              "For rare species without reliable records, do not infer taste, use, pairings, pollination or care from similar genera.",
              "Fill pairings, pollination and care only with reliable or clearly marked details.",
              "If pairings, pollination or care are unknown, say so in full sentences instead of leaving fields empty.",
              "Set years_to_fruit and self_fertile only when reliable; otherwise null.",
            ],
        retry_hint: retryHint ?? null,
        species: context,
      }),
    },
  ];
}

async function generateDraft(
  ai: AiConfig,
  context: Record<string, unknown>,
  locale: TargetLocale,
): Promise<EnrichmentDraft> {
  const requestDraft = async (retryHint?: string) => {
    const response = await fetchWithRetry(`${ai.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${ai.apiKey}`,
        "Content-Type": "application/json",
        "User-Agent": USER_AGENT,
      },
      body: JSON.stringify({
        model: ai.model,
        temperature: 0.35,
        response_format: { type: "json_object" },
        messages: buildPromptMessages(locale, context, retryHint),
      }),
    });

    if (!response.ok) {
      const body = await response.text();
      throw new Error(`KI HTTP ${response.status}: ${body.slice(0, 280)}`);
    }

    const payload = (await response.json()) as {
      choices?: { message?: { content?: string | null } }[];
    };
    const content = payload.choices?.[0]?.message?.content;
    if (!content) throw new Error("KI-Antwort ohne Inhalt");
    return parseDraft(extractJsonObject(content));
  };

  let draft: EnrichmentDraft;
  try {
    draft = await requestDraft();
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    draft = await requestDraft(
      locale === "de"
        ? `Der vorherige Entwurf war unvollständig (${message}). Liefere alle Pflichtfelder vollständig. fresh_rating und processed_rating müssen ganze Zahlen von 1 bis 5 sein. Unbekanntes ehrlich kennzeichnen, Pflichttexte aber nicht leer lassen.`
        : `The previous draft was incomplete (${message}). Return every required field. fresh_rating and processed_rating must be integers from 1 to 5. Mark unknowns honestly, but do not leave required texts empty.`,
    );
  }
  if (!looksGeneric(draft)) return draft;
  return requestDraft(
    locale === "de"
      ? "Der vorherige Entwurf war zu generisch. Schreibe konkrete, artspezifische Lexikontexte ohne Platzhalter."
      : "The previous draft was too generic. Write concrete, species-specific encyclopedia text without placeholders.",
  );
}

async function loadFruitTargets(sb: SupabaseClient): Promise<SpeciesRow[]> {
  const profiles = await fetchAllRows<{ species_id: string }>((from, to) =>
    sb
      .from("species_profiles")
      .select("species_id")
      .contains("used_parts", ["fruit"])
      .order("species_id", { ascending: true })
      .range(from, to),
  );

  const ids = profiles.map((row) => row.species_id);
  const species: SpeciesRow[] = [];
  for (let i = 0; i < ids.length; i += ID_IN_CHUNK) {
    const chunk = ids.slice(i, i + ID_IN_CHUNK);
    const { data, error } = await sb
      .from("species")
      .select("id, scientific_name, authorship, description, genus_id, is_accepted")
      .in("id", chunk)
      .eq("is_accepted", true);
    if (error) throw new Error(`Arten laden fehlgeschlagen: ${error.message}`);
    for (const row of data ?? []) {
      species.push({
        id: row.id as string,
        scientific_name: row.scientific_name as string,
        authorship: (row.authorship as string | null) ?? null,
        description: (row.description as string | null) ?? null,
        genus_id: row.genus_id as string,
      });
    }
  }

  species.sort(
    (a, b) =>
      a.scientific_name.localeCompare(b.scientific_name, "en") || a.id.localeCompare(b.id),
  );
  return species;
}

async function loadProfiles(
  sb: SupabaseClient,
  speciesIds: string[],
  schema: SchemaCaps,
): Promise<Map<string, ProfileRow>> {
  const rows = await loadInChunks(speciesIds, async (chunk) => {
    const { data, error } = await sb
      .from("species_profiles")
      .select(profileSelect(schema))
      .in("species_id", chunk);
    if (error) throw new Error(error.message);
    return (data ?? []) as unknown as ProfileRow[];
  });
  return new Map(rows.map((row) => [row.species_id, row]));
}

async function isCuratedNow(
  sb: SupabaseClient,
  speciesId: string,
): Promise<boolean> {
  const { data, error } = await sb
    .from("species_profiles")
    .select("curated_by_team")
    .eq("species_id", speciesId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data?.curated_by_team === true;
}

async function writeProfile(
  sb: SupabaseClient,
  speciesId: string,
  payload: Record<string, unknown>,
  exists: boolean,
) {
  if (await isCuratedNow(sb, speciesId)) {
    throw new Error("curated_by_team wurde zwischenzeitlich gesetzt");
  }
  if (exists) {
    const updatePayload = { ...payload };
    delete updatePayload.species_id;
    const { error } = await sb
      .from("species_profiles")
      .update(updatePayload)
      .eq("species_id", speciesId)
      .eq("curated_by_team", false);
    if (error) throw new Error(error.message);
    return;
  }
  const { error } = await sb.from("species_profiles").insert({
    ...payload,
    curated_by_team: false,
  });
  if (error) throw new Error(error.message);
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
  const schema = await detectSchema(sb);
  const missing = missingWriteColumns(schema, options.locale);
  if (missing.length > 0) {
    const migrationHint =
      options.locale === "en"
        ? "Englische Profilspalten fehlen noch; zuerst de anreichern, danach die EN-Migration anwenden."
        : "Bitte supabase/migrations/008_species_profiles_ai_enrichment.sql und 012_species_profiles_culture_notes.sql anwenden.";
    const message = `species_profiles fehlen Spalten: ${missing.join(", ")}. ${migrationHint}`;
    if (!options.dryRun) throw new Error(message);
    console.warn(message);
  }

  const ai = resolveAiConfig(options.model);
  const targets = await loadFruitTargets(sb);
  let species: SpeciesRow[];
  if (options.speciesNames.length > 0) {
    const wanted = new Map(
      targets.map((row) => [row.scientific_name.toLowerCase(), row] as const),
    );
    species = [];
    for (const name of options.speciesNames) {
      const match = wanted.get(name.toLowerCase());
      if (!match) {
        throw new Error(`Fruchtart nicht gefunden: ${name}`);
      }
      species.push(match);
    }
  } else {
    species = targets.slice(options.offset, options.offset + options.limit);
  }
  console.log(
    `${options.dryRun ? "Dry-run" : "Schreiben"} · ${species.length} von ${targets.length} Fruchtarten · ` +
      `${options.speciesNames.length > 0 ? `Arten ${options.speciesNames.join(", ")}` : `offset ${options.offset} · limit ${options.limit}`} · ` +
      `Sprache ${options.locale} · Modell ${ai.provider}:${ai.model}` +
      `${options.upgradeModel ? " · upgrade-model" : ""}`,
  );

  if (species.length === 0) {
    console.log("Keine Arten in diesem Fenster.");
    return;
  }

  const speciesIds = species.map((row) => row.id);
  const genusIds = [...new Set(species.map((row) => row.genus_id))];
  const [profiles, vernaculars, genera] = await Promise.all([
    loadProfiles(sb, speciesIds, schema),
    loadInChunks(speciesIds, async (chunk) => {
      const { data, error } = await sb
        .from("vernacular_names")
        .select("species_id, name, language_code, is_preferred")
        .in("species_id", chunk);
      if (error) throw new Error(error.message);
      return (data ?? []) as VernacularRow[];
    }),
    loadInChunks(genusIds, async (chunk) => {
      const { data, error } = await sb
        .from("genera")
        .select("id, scientific_name, family_id")
        .in("id", chunk);
      if (error) throw new Error(error.message);
      return (data ?? []) as GenusRow[];
    }),
  ]);

  const familyIds = [...new Set(genera.map((row) => row.family_id))];
  const families = await loadInChunks(familyIds, async (chunk) => {
    const { data, error } = await sb
      .from("families")
      .select("id, scientific_name, name_de")
      .in("id", chunk);
    if (error) throw new Error(error.message);
    return (data ?? []) as FamilyRow[];
  });

  const genusById = new Map(genera.map((row) => [row.id, row]));
  const familyById = new Map(families.map((row) => [row.id, row]));
  const namesBySpecies = new Map<string, VernacularRow[]>();
  for (const row of vernaculars) {
    const list = namesBySpecies.get(row.species_id) ?? [];
    list.push(row);
    namesBySpecies.set(row.species_id, list);
  }

  let skippedCurated = 0;
  let skippedComplete = 0;
  let drafted = 0;
  let written = 0;
  let failed = 0;

  for (const [index, row] of species.entries()) {
    const profile = profiles.get(row.id);
    if (schema.curatedByTeam && profile?.curated_by_team === true) {
      skippedCurated += 1;
      console.log(`skip curated · ${row.scientific_name}`);
      continue;
    }
    const upgradeThis = shouldUpgradeProfile(profile, schema, options.upgradeModel);
    const alreadyComplete = isCompleteProfile(profile, schema, options.locale);
    if (alreadyComplete && !upgradeThis && !options.dryRun) {
      skippedComplete += 1;
      console.log(`skip complete · ${row.scientific_name}`);
      continue;
    }
    if (alreadyComplete && !upgradeThis && options.dryRun) {
      console.log(
        `vorschau · ${row.scientific_name}: bestehendes Profil bleibt beim Live-Lauf unangetastet`,
      );
    }
    if (upgradeThis) {
      console.log(
        `upgrade · ${row.scientific_name}` +
          `${isMiniSource(profile?.enrichment_source) ? " · gpt-4o-mini" : ""}` +
          `${missingCultureFields(profile, schema) ? " · Kulturfelder fehlen" : ""}`,
      );
    }

    const genus = genusById.get(row.genus_id);
    const family = genus ? familyById.get(genus.family_id) : undefined;
    const names = namesBySpecies.get(row.id) ?? [];
    try {
      const existingTexts = localeTexts(profile, options.locale);
      const draft = await generateDraft(
        ai,
        {
          scientific_name: row.scientific_name,
          authorship: row.authorship,
          description: row.description,
          genus: genus?.scientific_name ?? null,
          family: family?.scientific_name ?? null,
          family_de: family?.name_de ?? null,
          vernacular_names: names.map((item) => ({
            name: item.name,
            language_code: item.language_code,
            is_preferred: item.is_preferred,
          })),
          tastes: profile?.tastes ?? [],
          uses: profile?.uses ?? [],
          used_parts: profile?.used_parts ?? [],
          unique_feature: profile?.unique_feature ?? null,
          existing: {
            fresh_rating: profile?.fresh_rating ?? null,
            processed_rating: profile?.processed_rating ?? null,
            best_use: existingTexts.best_use ?? null,
            prep_tip: existingTexts.prep_tip ?? null,
            flavor_notes: existingTexts.flavor_notes ?? null,
            pairings_notes: profile?.pairings_notes ?? null,
            years_to_fruit: profile?.years_to_fruit ?? null,
            pollination_notes: profile?.pollination_notes ?? null,
            self_fertile: profile?.self_fertile ?? null,
            care_notes: profile?.care_notes ?? null,
          },
        },
        options.locale,
      );
      const draftLeaks = detectScriptLeaks(row.id, options.locale, {
        best_use: draft.best_use,
        prep_tip: draft.prep_tip,
        flavor_notes: draft.flavor_notes,
        pairings_notes: draft.pairings_notes,
        pollination_notes: draft.pollination_notes,
        care_notes: draft.care_notes,
      });
      reportScriptLeaks(draftLeaks, {
        block: options.blockScriptLeaks,
        label: "script-guard",
      });
      const guardedDraft = guardRecordTexts(
        row.id,
        options.locale,
        draft as unknown as Record<string, unknown>,
        [
          "best_use",
          "prep_tip",
          "flavor_notes",
          "pairings_notes",
          "pollination_notes",
          "care_notes",
        ],
      ).record as typeof draft;
      const merged = mergeDraft(profile, guardedDraft, options.locale, upgradeThis);
      const payload = options.dryRun
        ? {
            species_id: row.id,
            fresh_rating: draft.fresh_rating,
            processed_rating: draft.processed_rating,
            best_use: draft.best_use,
            prep_tip: draft.prep_tip,
            flavor_notes: draft.flavor_notes,
            pairings_notes: draft.pairings_notes,
            years_to_fruit: draft.years_to_fruit,
            pollination_notes: draft.pollination_notes,
            self_fertile: draft.self_fertile,
            care_notes: draft.care_notes,
            needs_review: true,
            enrichment_source: `ai:${ai.provider}:${ai.model}:${options.locale}`,
          }
        : buildWritePayload(row.id, profile, merged, schema, ai, options.locale, upgradeThis);
      drafted += 1;
      console.log(
        `${options.dryRun ? "würde schreiben" : "entwurf"} · ${row.scientific_name}\n` +
          JSON.stringify(payload, null, 2),
      );
      if (!options.dryRun) {
        if (missing.length > 0) {
          throw new Error("Schreibzugriff ohne Enrichment-Spalten blockiert");
        }
        if (await isCuratedNow(sb, row.id)) {
          skippedCurated += 1;
          console.log(`skip curated · ${row.scientific_name}`);
          continue;
        }
        const freshProfiles = await loadProfiles(sb, [row.id], schema);
        const freshProfile = freshProfiles.get(row.id);
        if (freshProfile?.curated_by_team === true) {
          skippedCurated += 1;
          console.log(`skip curated · ${row.scientific_name}`);
          continue;
        }
        const liveUpgrade = shouldUpgradeProfile(freshProfile, schema, options.upgradeModel);
        const liveMerged = mergeDraft(freshProfile, draft, options.locale, liveUpgrade);
        const livePayload = buildWritePayload(
          row.id,
          freshProfile,
          liveMerged,
          schema,
          ai,
          options.locale,
          liveUpgrade,
        );
        await writeProfile(sb, row.id, livePayload, Boolean(freshProfile ?? profile));
        written += 1;
      }
    } catch (err) {
      failed += 1;
      const message = err instanceof Error ? err.message : String(err);
      console.error(`fehler · ${row.scientific_name} · ${message}`);
    }

    if (index + 1 < species.length) await sleep(AI_SLEEP_MS);
  }

  console.log(
    `fertig · entwürfe ${drafted} · geschrieben ${written} · ` +
      `kuratiert ${skippedCurated} · vollständig ${skippedComplete} · fehler ${failed}`,
  );
  if (failed > 0) process.exitCode = 1;
}

main().catch((err) => {
  const message = err instanceof Error ? err.message : String(err);
  console.error(message);
  process.exit(1);
});
