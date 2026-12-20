/**
 * Batch-KI-Enrichment für species_profiles.
 * Erzeugt deutsche Entwürfe für unvollständige Profile und markiert sie zum Review.
 * curated_by_team = true wird niemals überschrieben.
 *
 *   npx tsx scripts/enrich-species-profiles.ts --dry-run --limit 50
 *   npx tsx scripts/enrich-species-profiles.ts --limit 50 --offset 0
 *
 * Env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY,
 *      OPENAI_API_KEY oder XAI_API_KEY / GROQ_API_KEY / OPENROUTER_API_KEY
 */

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const DEFAULT_LIMIT = 50;
const AI_SLEEP_MS = 700;
const MAX_FETCH_ATTEMPTS = 6;
const ID_IN_CHUNK = 50;
const FETCH_TIMEOUT_MS = 45_000;
const USER_AGENT = "Fruitimap/0.1 (species-profile enrichment; educational catalog)";

const TARGET_FIELDS = [
  "fresh_rating",
  "processed_rating",
  "best_use",
  "prep_tip",
  "flavor_notes",
] as const;

type CliOptions = {
  limit: number;
  offset: number;
  dryRun: boolean;
  help: boolean;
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
};

type SchemaCaps = {
  curatedByTeam: boolean;
  freshRating: boolean;
  processedRating: boolean;
  bestUse: boolean;
  prepTip: boolean;
  flavorNotes: boolean;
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

function parseArgs(argv: string[]): CliOptions {
  let limit = DEFAULT_LIMIT;
  let offset = 0;
  let dryRun = false;
  let help = false;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = argv[i + 1];
    if (arg === "--help" || arg === "-h") {
      help = true;
    } else if (arg === "--dry-run") {
      dryRun = true;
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
  return { limit, offset, dryRun, help };
}

function printHelp() {
  console.log(`Batch-KI-Enrichment für species_profiles

  npx tsx scripts/enrich-species-profiles.ts --dry-run --limit 50
  npx tsx scripts/enrich-species-profiles.ts --limit 50 --offset 0

  --limit     Anzahl Arten (Standard: 50)
  --offset    Start in species, sortiert nach scientific_name
  --dry-run   Nur Terminal-Ausgabe, kein Schreibzugriff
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

function resolveAiConfig(): AiConfig {
  const openaiKey = optionalEnv("OPENAI_API_KEY");
  if (openaiKey) {
    return {
      apiKey: openaiKey,
      baseUrl: (optionalEnv("OPENAI_BASE_URL") ?? "https://api.openai.com/v1").replace(/\/$/, ""),
      model: optionalEnv("OPENAI_MODEL") ?? "gpt-4o-mini",
      provider: "openai",
    };
  }
  const xaiKey = optionalEnv("XAI_API_KEY");
  if (xaiKey) {
    return {
      apiKey: xaiKey,
      baseUrl: (optionalEnv("XAI_BASE_URL") ?? "https://api.x.ai/v1").replace(/\/$/, ""),
      model: optionalEnv("XAI_MODEL") ?? "grok-2-latest",
      provider: "xai",
    };
  }
  const groqKey = optionalEnv("GROQ_API_KEY");
  if (groqKey) {
    return {
      apiKey: groqKey,
      baseUrl: (optionalEnv("GROQ_BASE_URL") ?? "https://api.groq.com/openai/v1").replace(/\/$/, ""),
      model: optionalEnv("GROQ_MODEL") ?? "llama-3.3-70b-versatile",
      provider: "groq",
    };
  }
  const openrouterKey = optionalEnv("OPENROUTER_API_KEY");
  if (openrouterKey) {
    return {
      apiKey: openrouterKey,
      baseUrl: (optionalEnv("OPENROUTER_BASE_URL") ?? "https://openrouter.ai/api/v1").replace(/\/$/, ""),
      model: optionalEnv("OPENROUTER_MODEL") ?? "openai/gpt-4o-mini",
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
    needsReview,
    reviewStatus,
    enrichmentSource,
  };
}

function missingWriteColumns(schema: SchemaCaps): string[] {
  const missing: string[] = [];
  if (!schema.curatedByTeam) missing.push("curated_by_team");
  if (!schema.freshRating) missing.push("fresh_rating");
  if (!schema.processedRating) missing.push("processed_rating");
  if (!schema.bestUse) missing.push("best_use");
  if (!schema.prepTip) missing.push("prep_tip");
  if (!schema.flavorNotes) missing.push("flavor_notes");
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
  if (schema.needsReview) fields.push("needs_review");
  if (schema.reviewStatus) fields.push("review_status");
  if (schema.enrichmentSource) fields.push("enrichment_source");
  return fields.join(", ");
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

function isCompleteProfile(profile: ProfileRow | undefined, schema: SchemaCaps): boolean {
  if (!profile) return false;
  if (schema.freshRating && !hasRating(profile.fresh_rating)) return false;
  if (schema.processedRating && !hasRating(profile.processed_rating)) return false;
  if (schema.bestUse && !hasText(profile.best_use)) return false;
  if (schema.prepTip && !hasText(profile.prep_tip)) return false;
  if (schema.flavorNotes && !hasText(profile.flavor_notes)) return false;
  return TARGET_FIELDS.every((field) => {
    if (field === "fresh_rating") return schema.freshRating;
    if (field === "processed_rating") return schema.processedRating;
    if (field === "best_use") return schema.bestUse;
    if (field === "prep_tip") return schema.prepTip;
    return schema.flavorNotes;
  });
}

function clampRating(value: unknown): number | null {
  const numeric = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(numeric)) return null;
  const rounded = Math.round(numeric);
  if (rounded < 1 || rounded > 5) return null;
  return rounded;
}

function cleanGermanText(value: unknown, maxLen: number): string | null {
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
  const bestUse = cleanGermanText(row.best_use, 240);
  const prepTip = cleanGermanText(row.prep_tip, 500);
  const flavorNotes = cleanGermanText(row.flavor_notes, 500);
  if (fresh == null || processed == null || !bestUse || !prepTip || !flavorNotes) {
    throw new Error("KI-Antwort unvollständig oder außerhalb der Skala 1-5");
  }
  return {
    fresh_rating: fresh,
    processed_rating: processed,
    best_use: bestUse,
    prep_tip: prepTip,
    flavor_notes: flavorNotes,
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

function mergeDraft(profile: ProfileRow | undefined, draft: EnrichmentDraft): EnrichmentDraft {
  return {
    fresh_rating: hasRating(profile?.fresh_rating) ? Number(profile?.fresh_rating) : draft.fresh_rating,
    processed_rating: hasRating(profile?.processed_rating)
      ? Number(profile?.processed_rating)
      : draft.processed_rating,
    best_use: hasText(profile?.best_use) ? String(profile?.best_use).trim() : draft.best_use,
    prep_tip: hasText(profile?.prep_tip) ? String(profile?.prep_tip).trim() : draft.prep_tip,
    flavor_notes: hasText(profile?.flavor_notes)
      ? String(profile?.flavor_notes).trim()
      : draft.flavor_notes,
  };
}

function buildWritePayload(
  speciesId: string,
  draft: EnrichmentDraft,
  schema: SchemaCaps,
  ai: AiConfig,
): Record<string, unknown> {
  const payload: Record<string, unknown> = { species_id: speciesId };
  if (schema.freshRating) payload.fresh_rating = draft.fresh_rating;
  if (schema.processedRating) payload.processed_rating = draft.processed_rating;
  if (schema.bestUse) payload.best_use = draft.best_use;
  if (schema.prepTip) payload.prep_tip = draft.prep_tip;
  if (schema.flavorNotes) payload.flavor_notes = draft.flavor_notes;
  if (schema.needsReview) payload.needs_review = true;
  if (schema.reviewStatus) payload.review_status = "needs_review";
  if (schema.enrichmentSource) payload.enrichment_source = `ai:${ai.provider}:${ai.model}`;
  return payload;
}

async function generateDraft(
  ai: AiConfig,
  context: Record<string, unknown>,
): Promise<EnrichmentDraft> {
  const response = await fetchWithRetry(`${ai.baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${ai.apiKey}`,
      "Content-Type": "application/json",
      "User-Agent": USER_AGENT,
    },
    body: JSON.stringify({
      model: ai.model,
      temperature: 0.2,
      response_format: { type: "json_object" },
      messages: [
        {
          role: "system",
          content:
            "Du bist Botanikerin für essbare Früchte. Antworte nur mit JSON. " +
            "fresh_rating und processed_rating sind ganze Zahlen von 1 bis 5. " +
            "best_use, prep_tip und flavor_notes schreibst du auf Deutsch, knapp und sachlich. " +
            "Keine erfundenen Studien, keine medizinischen Heilversprechen.",
        },
        {
          role: "user",
          content: JSON.stringify({
            aufgabe:
              "Erzeuge einen Review-Entwurf für das Fruchtprofil. " +
              "1 = kaum geeignet, 5 = sehr gut geeignet.",
            felder: {
              fresh_rating: "Eignung zum Frischverzehr",
              processed_rating: "Eignung zur Verarbeitung",
              best_use: "beste Verwendung, ein kurzer deutscher Satz oder Stichwort",
              prep_tip: "kurzer Zubereitungshinweis",
              flavor_notes: "Geschmack, Textur, typische Aromen",
            },
            art: context,
          }),
        },
      ],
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
}

async function loadSpeciesPage(
  sb: SupabaseClient,
  options: CliOptions,
): Promise<SpeciesRow[]> {
  const from = options.offset;
  const to = options.offset + options.limit - 1;
  const { data, error } = await sb
    .from("species")
    .select("id, scientific_name, authorship, description, genus_id")
    .order("scientific_name", { ascending: true })
    .order("id", { ascending: true })
    .range(from, to);
  if (error) throw new Error(error.message);
  return (data ?? []) as SpeciesRow[];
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
  const missing = missingWriteColumns(schema);
  if (missing.length > 0) {
    const message =
      `species_profiles fehlen Spalten: ${missing.join(", ")}. ` +
      "Bitte supabase/migrations/008_species_profiles_ai_enrichment.sql anwenden.";
    if (!options.dryRun) throw new Error(message);
    console.warn(message);
  }

  const ai = resolveAiConfig();
  const species = await loadSpeciesPage(sb, options);
  console.log(
    `${options.dryRun ? "Dry-run" : "Schreiben"} · ${species.length} Arten · ` +
      `offset ${options.offset} · limit ${options.limit} · Modell ${ai.provider}:${ai.model}`,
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
    if (isCompleteProfile(profile, schema)) {
      skippedComplete += 1;
      console.log(`skip complete · ${row.scientific_name}`);
      continue;
    }

    const genus = genusById.get(row.genus_id);
    const family = genus ? familyById.get(genus.family_id) : undefined;
    const names = namesBySpecies.get(row.id) ?? [];
    try {
      const draft = await generateDraft(ai, {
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
          best_use: profile?.best_use ?? null,
          prep_tip: profile?.prep_tip ?? null,
          flavor_notes: profile?.flavor_notes ?? null,
        },
      });
      const merged = mergeDraft(profile, draft);
      const payload = buildWritePayload(row.id, merged, schema, ai);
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
        await writeProfile(sb, row.id, payload, Boolean(profile));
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
