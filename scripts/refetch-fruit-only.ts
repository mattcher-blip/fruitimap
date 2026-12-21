/**
 * Sucht Fruchtfotos für Audit-Fälle needs_replacement oder Arten ohne Bild.
 * Reihenfolge: iNaturalist (Frucht-Annotationen), GBIF (ohne Specimen),
 * Wikimedia Commons nur als Fallback, wenn die ersten beiden keine Treffer liefern.
 * Neue Treffer landen als candidate in species_media_audit.
 * Bestehende species_media-Einträge werden nicht überschrieben oder gelöscht.
 *
 *   npx tsx scripts/refetch-fruit-only.ts --dry-run --limit 10
 *   npx tsx scripts/refetch-fruit-only.ts --limit 25 --offset 0
 *   npx tsx scripts/refetch-fruit-only.ts --missing-media --genus Eugenia --dry-run --limit 25
 *
 * Vorher Audit ausführen und 009_species_media_audit.sql anwenden.
 */

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const DEFAULT_LIMIT = 25;
const MAX_CANDIDATES_PER_SPECIES = 4;
const INAT_SLEEP_MS = 1100;
const GBIF_SLEEP_MS = 700;
const WIKI_SLEEP_MS = 1100;
const WIKI_RETRY_MS = 2000;
const MAX_FETCH_ATTEMPTS = 6;
const WIKI_MAX_ATTEMPTS = 2;
const ID_IN_CHUNK = 50;
const USER_AGENT = "Fruitimap/0.1 (fruit-only media refetch; educational catalog)";
const PHOTO_MEDIA_TYPES = ["fruit", "image", "illustration"] as const;
const ALLOWED_INAT_LICENSES = new Set(["cc0", "cc-by", "cc-by-sa"]);
const HERBARIUM_RE =
  /\b(herbarium|herbar(?:ium)? sheet|pressed specimen|exsiccata|isotype|holotype|lectotype|syntype|specimen sheet|museum specimen)\b/i;
const GBIF_SPECIMEN_RECORDS = new Set([
  "PRESERVED_SPECIMEN",
  "FOSSIL_SPECIMEN",
  "LIVING_SPECIMEN",
  "MATERIAL_SAMPLE",
]);

type CliOptions = {
  limit: number;
  offset: number;
  dryRun: boolean;
  missingMedia: boolean;
  genus: string | null;
  skipInaturalist: boolean;
  skipGbif: boolean;
  skipWikimedia: boolean;
  help: boolean;
};

type TargetSpecies = {
  id: string;
  scientific_name: string;
};

type CandidateHit = {
  url: string;
  source: "inaturalist" | "gbif" | "wikimedia";
  sourceUrl: string;
  externalId: string;
  license: string;
  licenseUrl: string | null;
  attribution: string;
  caption: string | null;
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
  let missingMedia = false;
  let genus: string | null = null;
  let skipInaturalist = false;
  let skipGbif = false;
  let skipWikimedia = false;
  let help = false;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = argv[i + 1];
    if (arg === "--help" || arg === "-h") help = true;
    else if (arg === "--dry-run") dryRun = true;
    else if (arg === "--missing-media") missingMedia = true;
    else if (arg === "--skip-inaturalist") skipInaturalist = true;
    else if (arg === "--skip-gbif") skipGbif = true;
    else if (arg === "--skip-wikimedia") skipWikimedia = true;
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
    } else if (arg === "--genus" && next) {
      genus = next.trim();
      i += 1;
    } else if (arg.startsWith("--genus=")) {
      genus = arg.slice("--genus=".length).trim();
    } else {
      throw new Error(`Unbekanntes Argument: ${arg}`);
    }
  }
  if (genus !== null && !genus) {
    throw new Error("--genus braucht einen Gattungsnamen, z. B. Eugenia");
  }
  if (!Number.isInteger(limit) || limit < 1) {
    throw new Error("--limit muss eine ganze Zahl >= 1 sein");
  }
  if (!Number.isInteger(offset) || offset < 0) {
    throw new Error("--offset muss eine ganze Zahl >= 0 sein");
  }
  return {
    limit,
    offset,
    dryRun,
    missingMedia,
    genus,
    skipInaturalist,
    skipGbif,
    skipWikimedia,
    help,
  };
}

function printHelp() {
  console.log(`Frucht-Kandidaten für needs_replacement oder fehlende Medien

  npx tsx scripts/refetch-fruit-only.ts --dry-run --limit 10
  npx tsx scripts/refetch-fruit-only.ts --limit 25 --offset 0
  npx tsx scripts/refetch-fruit-only.ts --missing-media --genus Eugenia --dry-run --limit 25

  --limit             Anzahl Arten (Standard: 25)
  --offset            Start in der Zielliste
  --missing-media     Arten aus species ohne nutzbares Foto in species_media
  --genus             Optional auf eine Gattung begrenzen, z. B. Eugenia
  --dry-run           Treffer nur ausgeben, nichts in die Audit-Queue schreiben
  --skip-inaturalist  iNaturalist überspringen
  --skip-gbif         GBIF überspringen
  --skip-wikimedia    Wikimedia Commons überspringen

  Quellen: iNaturalist, dann GBIF, Wikimedia nur ohne Treffer der ersten beiden.
  Wikimedia: höchstens ein Retry nach 2s, danach wird Commons für die Art übersprungen.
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

function stripHtml(value: string | undefined | null): string {
  return (value ?? "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ")
    .trim();
}

function isHerbariumContext(...parts: Array<string | null | undefined>): boolean {
  return parts.some((part) => HERBARIUM_RE.test(part ?? ""));
}

const FRUIT_TERM_RE =
  /\b(fruit|fruits|frucht|früchte|drupe|berry|berries|pome|hesperidium|ripe|unripe|infructescence)\b/i;

function looksLikeFruitHit(...parts: Array<string | null | undefined>): boolean {
  return parts.some((part) => FRUIT_TERM_RE.test(part ?? ""));
}

function isUsableImageUrl(url: string | null | undefined): boolean {
  const trimmed = (url ?? "").trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function normalizeInatLicense(code: string | null | undefined): string | null {
  const raw = (code ?? "").trim().toLowerCase();
  if (!ALLOWED_INAT_LICENSES.has(raw)) return null;
  if (raw === "cc0") return "CC0";
  if (raw === "cc-by") return "CC-BY";
  return "CC-BY-SA";
}

function inatLicenseUrl(license: string): string {
  if (license === "CC0") return "https://creativecommons.org/publicdomain/zero/1.0/";
  if (license === "CC-BY") return "https://creativecommons.org/licenses/by/4.0/";
  return "https://creativecommons.org/licenses/by-sa/4.0/";
}

function licenseHasNcOrNd(value: string): boolean {
  return /\bNC\b|\bND\b|NONCOMMERCIAL|NO DERIV|BY-NC|BY-ND/.test(value);
}

function normalizeOpenLicense(
  raw: string | null | undefined,
): { license: string; licenseUrl: string | null } | null {
  const text = stripHtml(raw);
  if (!text) return null;
  const value = text.toUpperCase();
  if (licenseHasNcOrNd(value)) return null;
  if (value.includes("CC0") || value.includes("PUBLICDOMAIN/ZERO")) {
    return {
      license: "CC0",
      licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/",
    };
  }
  if (value.includes("CC BY-SA") || value.includes("CC-BY-SA") || value.includes("BY-SA")) {
    return {
      license: "CC-BY-SA",
      licenseUrl: "https://creativecommons.org/licenses/by-sa/4.0/",
    };
  }
  if (value.includes("CC BY") || value.includes("CC-BY") || /\/LICENSES\/BY\//.test(value)) {
    return {
      license: "CC-BY",
      licenseUrl: "https://creativecommons.org/licenses/by/4.0/",
    };
  }
  return null;
}

function completeAttribution(value: string | null | undefined): string | null {
  const text = stripHtml(value);
  if (!text) return null;
  if (/^(unknown|unbekannt|anonymous|anonym|wikimedia commons|n\/a|-)$/i.test(text)) {
    return null;
  }
  return text;
}

function completeSourceUrl(value: string | null | undefined): string | null {
  const text = (value ?? "").trim();
  if (!text) return null;
  try {
    const parsed = new URL(text);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") return text;
  } catch {
    return null;
  }
  return null;
}

function mediumInatUrl(url: string): string {
  return url.replace("/square.", "/medium.").replace("/thumb.", "/medium.");
}

function retryWaitMs(response: Response, attempt: number): number {
  const header = response.headers.get("retry-after")?.trim() ?? "";
  const seconds = Number(header);
  if (Number.isFinite(seconds) && seconds > 0) {
    return Math.min(60_000, Math.ceil(seconds * 1000));
  }
  const dateMs = Date.parse(header);
  if (Number.isFinite(dateMs)) {
    return Math.min(60_000, Math.max(1000, dateMs - Date.now()));
  }
  return Math.min(30_000, 2000 * 2 ** attempt);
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
      const wait = Math.min(30_000, 2000 * 2 ** attempt);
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
  const text = await response.text();
  if (/too many requests/i.test(text) && attempt + 1 < MAX_FETCH_ATTEMPTS) {
    const wait = retryWaitMs(response, attempt);
    console.warn(`Rate-Limit für ${url} · warte ${wait} ms`);
    await sleep(wait);
    return fetchJson(url, attempt + 1);
  }
  let payload: unknown;
  try {
    payload = JSON.parse(text);
  } catch {
    if (attempt + 1 < MAX_FETCH_ATTEMPTS) {
      const wait = Math.min(30_000, 2000 * 2 ** attempt);
      console.warn(`Ungültiges JSON für ${url} · warte ${wait} ms`);
      await sleep(wait);
      return fetchJson(url, attempt + 1);
    }
    throw new Error(`Ungültiges JSON für ${url}`);
  }
  if (payload && typeof payload === "object" && "error" in payload) {
    const apiError = (payload as { error?: { code?: string; info?: string } }).error;
    const code = apiError?.code ?? "";
    if (
      /too-busy|maxlag|ratelimited|cirrussearch-too-busy/i.test(code) &&
      attempt + 1 < MAX_FETCH_ATTEMPTS
    ) {
      const wait = retryWaitMs(response, attempt);
      console.warn(`API ${code || "error"} für ${url} · warte ${wait} ms`);
      await sleep(wait);
      return fetchJson(url, attempt + 1);
    }
    throw new Error(apiError?.info || `API-Fehler für ${url}`);
  }
  return payload;
}

class WikimediaUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "WikimediaUnavailableError";
  }
}

function isWikimediaThrottle(status: number, text: string, code = ""): boolean {
  return (
    status === 429 ||
    status >= 500 ||
    /too many requests/i.test(text) ||
    /too-busy|maxlag|ratelimited|cirrussearch-too-busy/i.test(code)
  );
}

async function fetchCommonsJson(url: string, attempt = 0): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(url, {
      headers: {
        Accept: "application/json",
        "User-Agent": USER_AGENT,
      },
      signal: AbortSignal.timeout(20_000),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (attempt + 1 < WIKI_MAX_ATTEMPTS) {
      console.warn(`Wikimedia-Netzwerkfehler · warte ${WIKI_RETRY_MS} ms · ${message}`);
      await sleep(WIKI_RETRY_MS);
      return fetchCommonsJson(url, attempt + 1);
    }
    throw new WikimediaUnavailableError(`Wikimedia nicht erreichbar: ${message}`);
  }

  const text = await response.text();
  let payload: unknown = null;
  let apiCode = "";
  let apiInfo = "";
  try {
    payload = JSON.parse(text);
    if (payload && typeof payload === "object" && "error" in payload) {
      const apiError = (payload as { error?: { code?: string; info?: string } }).error;
      apiCode = apiError?.code ?? "";
      apiInfo = apiError?.info ?? "";
    }
  } catch {
    payload = null;
  }

  const throttled = isWikimediaThrottle(response.status, text, apiCode);
  if (throttled || payload === null) {
    if (attempt + 1 < WIKI_MAX_ATTEMPTS) {
      const reason = apiCode || (response.ok ? "ungültiges JSON" : `HTTP ${response.status}`);
      console.warn(`Wikimedia gedrosselt (${reason}) · warte ${WIKI_RETRY_MS} ms`);
      await sleep(WIKI_RETRY_MS);
      return fetchCommonsJson(url, attempt + 1);
    }
    throw new WikimediaUnavailableError(
      apiInfo || apiCode || `Wikimedia HTTP ${response.status}`,
    );
  }
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} für ${url}`);
  }
  if (apiCode) {
    throw new Error(apiInfo || `API-Fehler für ${url}`);
  }
  return payload;
}

async function ensureAuditTable(sb: SupabaseClient) {
  const probe = await sb.from("species_media_audit").select("id").limit(1);
  if (probe.error) {
    throw new Error(
      `Audit-Tabelle fehlt oder ist nicht erreichbar: ${probe.error.message}. ` +
        "Bitte supabase/migrations/009_species_media_audit.sql anwenden.",
    );
  }
}

async function resolveGenusId(sb: SupabaseClient, genus: string): Promise<string> {
  const { data, error } = await sb
    .from("genera")
    .select("id, scientific_name")
    .ilike("scientific_name", genus)
    .maybeSingle();
  if (error) throw new Error(`Gattung laden fehlgeschlagen: ${error.message}`);
  if (!data?.id) throw new Error(`Gattung nicht gefunden: ${genus}`);
  return data.id as string;
}

async function loadSpeciesRows(
  sb: SupabaseClient,
  genusId: string | null,
): Promise<TargetSpecies[]> {
  return fetchAllRows<TargetSpecies>((from, to) => {
    let query = sb.from("species").select("id, scientific_name").order("scientific_name", {
      ascending: true,
    });
    if (genusId) query = query.eq("genus_id", genusId);
    return query.range(from, to);
  });
}

async function speciesIdsWithUsablePhoto(
  sb: SupabaseClient,
  speciesIds: string[],
): Promise<Set<string>> {
  const found = new Set<string>();
  for (let i = 0; i < speciesIds.length; i += ID_IN_CHUNK) {
    const chunk = speciesIds.slice(i, i + ID_IN_CHUNK);
    const { data, error } = await sb
      .from("species_media")
      .select("species_id, media_type, url")
      .in("species_id", chunk)
      .in("media_type", [...PHOTO_MEDIA_TYPES]);
    if (error) throw new Error(`Medien laden fehlgeschlagen: ${error.message}`);
    for (const row of data ?? []) {
      if (isUsableImageUrl(row.url as string | null)) found.add(row.species_id as string);
    }
  }
  return found;
}

async function loadMissingMediaTargets(
  sb: SupabaseClient,
  genusId: string | null,
): Promise<TargetSpecies[]> {
  const species = await loadSpeciesRows(sb, genusId);
  const withPhoto = await speciesIdsWithUsablePhoto(
    sb,
    species.map((row) => row.id),
  );
  return species
    .filter((row) => !withPhoto.has(row.id))
    .sort(
      (a, b) =>
        a.scientific_name.localeCompare(b.scientific_name, "en") || a.id.localeCompare(b.id),
    );
}

async function loadReplacementTargets(
  sb: SupabaseClient,
  genusId: string | null,
): Promise<TargetSpecies[]> {
  const auditRows = await fetchAllRows<{ species_id: string }>((from, to) =>
    sb
      .from("species_media_audit")
      .select("species_id")
      .eq("status", "needs_replacement")
      .range(from, to),
  );
  const ids = [...new Set(auditRows.map((row) => row.species_id))];
  const species: TargetSpecies[] = [];
  for (let i = 0; i < ids.length; i += ID_IN_CHUNK) {
    const chunk = ids.slice(i, i + ID_IN_CHUNK);
    let query = sb.from("species").select("id, scientific_name").in("id", chunk);
    if (genusId) query = query.eq("genus_id", genusId);
    const { data, error } = await query;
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

async function loadExistingUrls(sb: SupabaseClient, speciesId: string): Promise<Set<string>> {
  const urls = new Set<string>();
  const media = await sb.from("species_media").select("url").eq("species_id", speciesId);
  if (media.error) throw new Error(media.error.message);
  for (const row of media.data ?? []) {
    if (row.url) urls.add(String(row.url));
  }
  const audit = await sb
    .from("species_media_audit")
    .select("image_url, candidate_source, candidate_external_id")
    .eq("species_id", speciesId);
  if (audit.error) throw new Error(audit.error.message);
  for (const row of audit.data ?? []) {
    if (row.image_url) urls.add(String(row.image_url));
  }
  return urls;
}

async function loadQueuedExternalIds(
  sb: SupabaseClient,
  speciesId: string,
): Promise<Set<string>> {
  const queued = new Set<string>();
  const { data, error } = await sb
    .from("species_media_audit")
    .select("candidate_source, candidate_external_id")
    .eq("species_id", speciesId)
    .not("candidate_external_id", "is", null);
  if (error) throw new Error(error.message);
  for (const row of data ?? []) {
    queued.add(`${row.candidate_source}:${row.candidate_external_id}`);
  }
  return queued;
}

async function findInatTaxonId(name: string): Promise<number | null> {
  const url = new URL("https://api.inaturalist.org/v1/taxa");
  url.searchParams.set("q", name);
  url.searchParams.set("rank", "species,hybrid");
  url.searchParams.set("per_page", "8");
  const payload = (await fetchJson(url.toString())) as {
    results?: { id: number; name?: string }[];
  };
  await sleep(INAT_SLEEP_MS);
  const needle = name.trim().toLowerCase();
  const hit =
    payload.results?.find((row) => row.name?.trim().toLowerCase() === needle) ??
    payload.results?.[0];
  return hit?.id ?? null;
}

async function findInatFruitCandidates(name: string): Promise<CandidateHit[]> {
  const taxonId = await findInatTaxonId(name);
  if (!taxonId) return [];

  const url = new URL("https://api.inaturalist.org/v1/observations");
  url.searchParams.set("taxon_id", String(taxonId));
  url.searchParams.set("quality_grade", "research");
  url.searchParams.set("photos", "true");
  url.searchParams.set("photo_license", "cc0,cc-by,cc-by-sa");
  url.searchParams.set("term_id", "12");
  url.searchParams.set("term_value_id", "14");
  url.searchParams.set("per_page", "20");
  url.searchParams.set("order_by", "votes");
  const payload = (await fetchJson(url.toString())) as {
    results?: {
      id: number;
      uri?: string;
      description?: string | null;
      tags?: string[] | null;
      species_guess?: string | null;
      photos?: {
        id: number;
        license_code?: string | null;
        attribution?: string | null;
        url?: string | null;
      }[];
    }[];
  };
  await sleep(INAT_SLEEP_MS);

  const hits: CandidateHit[] = [];
  for (const observation of payload.results ?? []) {
    if (
      isHerbariumContext(
        observation.description,
        observation.species_guess,
        (observation.tags ?? []).join(" "),
      )
    ) {
      continue;
    }
    for (const photo of observation.photos ?? []) {
      const license = normalizeInatLicense(photo.license_code);
      const photoUrl = photo.url?.trim();
      if (!license || !photoUrl || !photo.id) continue;
      hits.push({
        url: mediumInatUrl(photoUrl),
        source: "inaturalist",
        sourceUrl:
          observation.uri || `https://www.inaturalist.org/observations/${observation.id}`,
        externalId: String(photo.id),
        license,
        licenseUrl: inatLicenseUrl(license),
        attribution: photo.attribution?.trim() || "iNaturalist",
        caption: `${name} fruit`,
      });
      if (hits.length >= MAX_CANDIDATES_PER_SPECIES) return hits;
    }
  }
  return hits;
}

async function findGbifFruitCandidates(name: string): Promise<CandidateHit[]> {
  const matchUrl = new URL("https://api.gbif.org/v1/species/match");
  matchUrl.searchParams.set("name", name);
  matchUrl.searchParams.set("rank", "SPECIES");
  const match = (await fetchJson(matchUrl.toString())) as {
    usageKey?: number;
    speciesKey?: number;
    matchType?: string;
  };
  await sleep(GBIF_SLEEP_MS);

  const taxonKey = match.speciesKey ?? match.usageKey;
  if (!taxonKey || match.matchType === "NONE") return [];

  const url = new URL("https://api.gbif.org/v1/occurrence/search");
  url.searchParams.set("taxonKey", String(taxonKey));
  url.searchParams.set("mediaType", "StillImage");
  url.searchParams.set("limit", "50");
  const payload = (await fetchJson(url.toString())) as {
    results?: {
      key?: number;
      basisOfRecord?: string;
      references?: string;
      occurrenceRemarks?: string;
      media?: {
        type?: string;
        identifier?: string;
        references?: string;
        creator?: string;
        rightsHolder?: string;
        license?: string;
        publisher?: string;
        title?: string;
        description?: string;
      }[];
    }[];
  };
  await sleep(GBIF_SLEEP_MS);

  const hits: CandidateHit[] = [];
  for (const occurrence of payload.results ?? []) {
    if (GBIF_SPECIMEN_RECORDS.has((occurrence.basisOfRecord ?? "").toUpperCase())) continue;
    if (isHerbariumContext(occurrence.occurrenceRemarks, occurrence.references)) continue;
    for (const media of occurrence.media ?? []) {
      if ((media.type ?? "StillImage") !== "StillImage") continue;
      if (isHerbariumContext(media.title, media.description, media.identifier, media.references)) {
        continue;
      }
      const photoUrl = media.identifier?.trim();
      const license = normalizeOpenLicense(media.license);
      const attribution = completeAttribution(media.creator || media.rightsHolder);
      const sourceUrl = completeSourceUrl(
        media.references ||
          occurrence.references ||
          (occurrence.key ? `https://www.gbif.org/occurrence/${occurrence.key}` : null),
      );
      if (!photoUrl || !license || !attribution || !sourceUrl) continue;
      if (!isUsableImageUrl(photoUrl)) continue;
      hits.push({
        url: photoUrl,
        source: "gbif",
        sourceUrl,
        externalId: `${occurrence.key ?? "occ"}:${photoUrl}`,
        license: license.license,
        licenseUrl: license.licenseUrl,
        attribution,
        caption: media.title?.trim() || `${name} fruit`,
      });
      if (hits.length >= MAX_CANDIDATES_PER_SPECIES) return hits;
    }
  }
  return hits;
}

type WikiPage = {
  pageid?: number;
  title?: string;
  imageinfo?: {
    url?: string;
    mime?: string;
    descriptionurl?: string;
    extmetadata?: Record<string, { value?: string }>;
  }[];
};

function commonsUrl(params: Record<string, string>): string {
  const url = new URL("https://commons.wikimedia.org/w/api.php");
  url.searchParams.set("action", "query");
  url.searchParams.set("format", "json");
  url.searchParams.set("origin", "*");
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value);
  }
  return url.toString();
}

function hitsFromWikiPages(
  pages: WikiPage[],
  fallbackCaption: string,
  assumeFruitCategory = false,
): CandidateHit[] {
  const hits: CandidateHit[] = [];
  for (const page of pages) {
    const info = page.imageinfo?.[0];
    const mime = (info?.mime ?? "").toLowerCase();
    const title = page.title ?? "";
    const description = stripHtml(info?.extmetadata?.ImageDescription?.value);
    if (!info?.url || !/^image\/(jpeg|jpg|png|webp|gif)$/.test(mime)) continue;
    const categories = info.extmetadata?.Categories?.value;
    if (isHerbariumContext(title, description, categories)) continue;
    if (!assumeFruitCategory && !looksLikeFruitHit(title, description, categories)) continue;
    const licenseInfo = normalizeOpenLicense(
      info.extmetadata?.LicenseShortName?.value || info.extmetadata?.License?.value,
    );
    const attribution = completeAttribution(
      info.extmetadata?.Artist?.value || info.extmetadata?.Credit?.value,
    );
    const sourceUrl = completeSourceUrl(
      info.descriptionurl ||
        (page.title
          ? `https://commons.wikimedia.org/wiki/${encodeURIComponent(page.title)}`
          : null),
    );
    if (!licenseInfo || !attribution || !sourceUrl) continue;
    hits.push({
      url: info.url,
      source: "wikimedia",
      sourceUrl,
      externalId: String(page.pageid ?? page.title ?? info.url),
      license: licenseInfo.license,
      licenseUrl:
        completeSourceUrl(stripHtml(info.extmetadata?.LicenseUrl?.value)) ||
        licenseInfo.licenseUrl,
      attribution,
      caption: title.replace(/^File:/, "") || fallbackCaption,
    });
  }
  return hits;
}

async function searchWikimedia(query: string): Promise<CandidateHit[]> {
  const payload = (await fetchCommonsJson(
    commonsUrl({
      generator: "search",
      gsrsearch: query,
      gsrnamespace: "6",
      gsrlimit: "10",
      prop: "imageinfo",
      iiprop: "url|mime|extmetadata",
    }),
  )) as { query?: { pages?: Record<string, WikiPage> } };
  await sleep(WIKI_SLEEP_MS);
  return hitsFromWikiPages(Object.values(payload.query?.pages ?? {}), query);
}

async function wikiCategoryMembers(
  categoryTitle: string,
): Promise<{ ns?: number; title?: string }[]> {
  const payload = (await fetchCommonsJson(
    commonsUrl({
      list: "categorymembers",
      cmtitle: categoryTitle,
      cmtype: "subcat|file",
      cmlimit: "50",
    }),
  )) as { query?: { categorymembers?: { ns?: number; title?: string }[] } };
  await sleep(WIKI_SLEEP_MS);
  return payload.query?.categorymembers ?? [];
}

async function wikiFilesByTitle(titles: string[]): Promise<CandidateHit[]> {
  if (titles.length === 0) return [];
  const payload = (await fetchCommonsJson(
    commonsUrl({
      titles: titles.slice(0, 10).join("|"),
      prop: "imageinfo",
      iiprop: "url|mime|extmetadata",
    }),
  )) as { query?: { pages?: Record<string, WikiPage> } };
  await sleep(WIKI_SLEEP_MS);
  return hitsFromWikiPages(Object.values(payload.query?.pages ?? {}), titles[0] ?? "fruit");
}

async function wikiCategoryFruitFiles(categoryTitle: string): Promise<CandidateHit[]> {
  const payload = (await fetchCommonsJson(
    commonsUrl({
      generator: "categorymembers",
      gcmtitle: categoryTitle,
      gcmtype: "file",
      gcmlimit: "12",
      prop: "imageinfo",
      iiprop: "url|mime|extmetadata",
    }),
  )) as { query?: { pages?: Record<string, WikiPage> } };
  await sleep(WIKI_SLEEP_MS);
  return hitsFromWikiPages(Object.values(payload.query?.pages ?? {}), categoryTitle, true);
}

async function findWikimediaFruitCandidates(name: string): Promise<CandidateHit[]> {
  const seen = new Set<string>();
  const hits: CandidateHit[] = [];
  const addHits = (found: CandidateHit[]) => {
    for (const hit of found) {
      if (seen.has(hit.externalId)) continue;
      seen.add(hit.externalId);
      hits.push(hit);
      if (hits.length >= MAX_CANDIDATES_PER_SPECIES) return true;
    }
    return false;
  };

  try {
    const members = await wikiCategoryMembers(`Category:${name}`);
    const fruitFileTitles = members
      .filter(
        (row) =>
          row.ns === 6 &&
          looksLikeFruitHit(row.title) &&
          !isHerbariumContext(row.title),
      )
      .map((row) => row.title)
      .filter((title): title is string => Boolean(title));
    if (addHits(await wikiFilesByTitle(fruitFileTitles))) return hits;

    const fruitCategories = members
      .filter(
        (row) =>
          row.ns === 14 &&
          looksLikeFruitHit(row.title) &&
          !isHerbariumContext(row.title),
      )
      .map((row) => row.title)
      .filter((title): title is string => Boolean(title))
      .slice(0, 3);
    for (const category of fruitCategories) {
      if (addHits(await wikiCategoryFruitFiles(category))) return hits;
    }
  } catch (err) {
    if (err instanceof WikimediaUnavailableError) throw err;
    const message = err instanceof Error ? err.message : String(err);
    console.warn(`Wikimedia-Kategorie · ${name} · ${message}`);
  }

  const queries = [`${name} fruit`, `${name} fruits`, `${name} fruit -herbarium`];
  for (const query of queries) {
    if (addHits(await searchWikimedia(query))) return hits;
  }
  return hits;
}

function uniqueCandidates(
  hits: CandidateHit[],
  existingUrls: Set<string>,
  queuedIds: Set<string>,
): CandidateHit[] {
  const out: CandidateHit[] = [];
  const seen = new Set<string>();
  for (const hit of hits) {
    const key = `${hit.source}:${hit.externalId}`;
    if (seen.has(key) || queuedIds.has(key) || existingUrls.has(hit.url)) continue;
    seen.add(key);
    out.push(hit);
    if (out.length >= MAX_CANDIDATES_PER_SPECIES) break;
  }
  return out;
}

async function queueCandidate(
  sb: SupabaseClient,
  speciesId: string,
  hit: CandidateHit,
) {
  const payload = {
    species_id: speciesId,
    media_id: null,
    image_url: hit.url,
    status: "candidate",
    candidate_source: hit.source,
    candidate_external_id: hit.externalId,
    candidate_source_url: hit.sourceUrl,
    candidate_license: hit.license,
    candidate_license_url: hit.licenseUrl,
    candidate_attribution: hit.attribution,
    candidate_caption: hit.caption,
  };
  const existing = await sb
    .from("species_media_audit")
    .select("id")
    .eq("species_id", speciesId)
    .eq("candidate_source", hit.source)
    .eq("candidate_external_id", hit.externalId)
    .maybeSingle();
  if (existing.error) throw new Error(existing.error.message);
  if (existing.data?.id) return;
  const inserted = await sb.from("species_media_audit").insert(payload);
  if (inserted.error) throw new Error(inserted.error.message);
}

async function collectCandidates(
  name: string,
  options: CliOptions,
): Promise<CandidateHit[]> {
  const hits: CandidateHit[] = [];
  if (!options.skipInaturalist) {
    try {
      hits.push(...(await findInatFruitCandidates(name)));
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.warn(`iNaturalist · ${name} · ${message}`);
    }
  }
  if (!options.skipGbif && hits.length < MAX_CANDIDATES_PER_SPECIES) {
    try {
      hits.push(...(await findGbifFruitCandidates(name)));
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.warn(`GBIF · ${name} · ${message}`);
    }
  }
  if (!options.skipWikimedia && hits.length === 0) {
    try {
      hits.push(...(await findWikimediaFruitCandidates(name)));
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.warn(`Wikimedia übersprungen · ${name} · ${message}`);
    }
  }
  return hits;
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
  await ensureAuditTable(sb);

  const genusId = options.genus ? await resolveGenusId(sb, options.genus) : null;
  const targets = options.missingMedia
    ? await loadMissingMediaTargets(sb, genusId)
    : await loadReplacementTargets(sb, genusId);
  const batch = targets.slice(options.offset, options.offset + options.limit);
  const mode = options.missingMedia ? "ohne Bild" : "needs_replacement";
  console.log(
    `Refetch · ${batch.length} von ${targets.length} Arten · ${mode}` +
      `${options.genus ? ` · Gattung ${options.genus}` : ""}` +
      ` · Offset ${options.offset}${options.dryRun ? " · dry-run" : ""}`,
  );

  let queued = 0;
  let empty = 0;
  let failed = 0;
  for (const species of batch) {
    try {
      const existingUrls = await loadExistingUrls(sb, species.id);
      const queuedIds = await loadQueuedExternalIds(sb, species.id);
      const hits = uniqueCandidates(
        await collectCandidates(species.scientific_name, options),
        existingUrls,
        queuedIds,
      );
      if (hits.length === 0) {
        empty += 1;
        console.log(`— ${species.scientific_name}: kein neuer Frucht-Kandidat`);
        continue;
      }
      for (const hit of hits) {
        console.log(
          `${options.dryRun ? "würde queue" : "candidate"} · ${species.scientific_name} · ` +
            `${hit.source} · ${hit.license} · ${hit.url}`,
        );
        if (!options.dryRun) {
          await queueCandidate(sb, species.id, hit);
          queued += 1;
        } else {
          queued += 1;
        }
      }
    } catch (err) {
      failed += 1;
      const message = err instanceof Error ? err.message : String(err);
      console.error(`fehler · ${species.scientific_name} · ${message}`);
    }
  }

  console.log(
    `fertig · kandidaten ${queued} · ohne treffer ${empty} · fehler ${failed}` +
      `${options.dryRun ? " · dry-run" : ""}`,
  );
  if (failed > 0) process.exitCode = 1;
}

main().catch((err) => {
  const message = err instanceof Error ? err.message : String(err);
  console.error(message);
  process.exitCode = 1;
});
