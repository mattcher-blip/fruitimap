/**
 * Batch: Fruchtfotos nach species_media.
 * Reihenfolge: iNaturalist (research, CC0/CC-BY/CC-BY-SA), Synonyme, GBIF.
 * Wikimedia Commons nur mit --allow-wikimedia-fallback, wenn iNat/GBIF kein freies Foto liefern.
 * Mit --skip-inaturalist beginnt die Suche direkt bei GBIF, danach optional Wikimedia.
 *
 *   npx tsx scripts/fetch-fruit-media.ts --limit 25 --offset 0
 *   npx tsx scripts/fetch-fruit-media.ts --include-seed --include-unprofiled
 *   npx tsx scripts/fetch-fruit-media.ts --retry-gaps --limit 25
 *   npx tsx scripts/fetch-fruit-media.ts --only-missing-media --limit 25
 *   npx tsx scripts/fetch-fruit-media.ts --allow-wikimedia-fallback --limit 25
 *   npx tsx scripts/fetch-fruit-media.ts --skip-inaturalist --allow-wikimedia-fallback --limit 25
 */

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const INAT_SLEEP_MS = 1100;
const GBIF_SLEEP_MS = 700;
const WIKI_SLEEP_MS = 400;
const RETRY_INAT_SLEEP_MS = 1800;
const RETRY_GBIF_SLEEP_MS = 1200;
const RETRY_WIKI_SLEEP_MS = 900;
const MAX_FETCH_ATTEMPTS = 6;
const MEDIA_ID_CHUNK = 50;
const PHOTO_MEDIA_TYPES = new Set(["fruit", "image", "illustration"]);
const USER_AGENT = "Fruitimap/0.1 (fruit-media batch; educational catalog)";
const ALLOWED_INAT_LICENSES = new Set(["cc0", "cc-by", "cc-by-sa"]);

type CliOptions = {
  limit: number;
  offset: number;
  includeSeed: boolean;
  includeUnprofiled: boolean;
  retryGaps: boolean;
  onlyMissingMedia: boolean;
  allowWikimediaFallback: boolean;
  skipInaturalist: boolean;
};

type SpeciesRow = {
  id: string;
  scientific_name: string;
};

type MediaMiss = {
  speciesId: string;
  scientificName: string;
  offset: number;
};

type MediaHit = {
  url: string;
  source: "inaturalist" | "gbif" | "wikimedia";
  sourceType: "inaturalist" | "gbif" | "wikimedia";
  sourceName: string;
  sourceUrl: string;
  externalId: string;
  license: string;
  licenseUrl: string | null;
  attribution: string;
  caption: string | null;
  needsReview: boolean;
};

type GapRow = {
  species_id: string;
  scientific_name: string;
  status: string | null;
  notes?: string | null;
};

let inatSleepMs = INAT_SLEEP_MS;
let gbifSleepMs = GBIF_SLEEP_MS;
let wikiSleepMs = WIKI_SLEEP_MS;
let sourceTypeColumnAvailable: boolean | null = null;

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
  let limit = 25;
  let offset = 0;
  let includeSeed = false;
  let includeUnprofiled = false;
  let retryGaps = false;
  let onlyMissingMedia = false;
  let allowWikimediaFallback = false;
  let skipInaturalist = false;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = argv[i + 1];
    if (arg === "--limit" && next) {
      limit = Number(next);
      i += 1;
    } else if (arg.startsWith("--limit=")) {
      limit = Number(arg.slice("--limit=".length));
    } else if (arg === "--offset" && next) {
      offset = Number(next);
      i += 1;
    } else if (arg.startsWith("--offset=")) {
      offset = Number(arg.slice("--offset=".length));
    } else if (arg === "--include-seed") {
      includeSeed = true;
    } else if (arg === "--include-unprofiled") {
      includeUnprofiled = true;
    } else if (arg === "--retry-gaps") {
      retryGaps = true;
    } else if (arg === "--only-missing-media") {
      onlyMissingMedia = true;
    } else if (arg === "--allow-wikimedia-fallback") {
      allowWikimediaFallback = true;
    } else if (arg === "--skip-inaturalist") {
      skipInaturalist = true;
    }
  }
  if (!Number.isFinite(limit) || limit < 1) {
    throw new Error("--limit muss eine positive Zahl sein");
  }
  if (!Number.isFinite(offset) || offset < 0) {
    throw new Error("--offset muss 0 oder größer sein");
  }
  return {
    limit: Math.floor(limit),
    offset: Math.floor(offset),
    includeSeed,
    includeUnprofiled,
    retryGaps,
    onlyMissingMedia,
    allowWikimediaFallback,
    skipInaturalist,
  };
}

function isRetryMode(options: CliOptions): boolean {
  return options.retryGaps || options.onlyMissingMedia;
}

function fruitUsedParts(includeSeed: boolean): string[] {
  return includeSeed ? ["fruit", "aril", "seed"] : ["fruit", "aril"];
}

function usedPartsMatch(parts: string[] | null | undefined, allowed: string[]): boolean {
  const set = new Set((parts ?? []).map((part) => part.trim().toLowerCase()));
  return allowed.some((part) => set.has(part));
}

function isUsableImageUrl(url: string | null | undefined): boolean {
  const trimmed = (url ?? "").trim();
  if (!trimmed) return false;
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

async function fetchAllRows<T>(
  load: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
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

async function loadScopedSpecies(
  sb: SupabaseClient,
  options: CliOptions,
): Promise<SpeciesRow[]> {
  const allowed = fruitUsedParts(options.includeSeed);
  const profiles = await fetchAllRows<{
    species_id: string;
    used_parts: string[] | null;
  }>((from, to) =>
    sb
      .from("species_profiles")
      .select("species_id, used_parts")
      .order("species_id", { ascending: true })
      .range(from, to),
  );
  const profileBySpecies = new Map(
    profiles.map((row) => [row.species_id, row.used_parts ?? []]),
  );

  const species = await fetchAllRows<SpeciesRow>((from, to) =>
    sb
      .from("species")
      .select("id, scientific_name")
      .order("scientific_name", { ascending: true })
      .order("id", { ascending: true })
      .range(from, to),
  );

  return species.filter((row) => {
    const parts = profileBySpecies.get(row.id);
    if (!parts) return options.includeUnprofiled;
    return usedPartsMatch(parts, allowed);
  });
}

async function loadTargetSpecies(
  sb: SupabaseClient,
  options: CliOptions,
): Promise<SpeciesRow[]> {
  const filtered = await loadScopedSpecies(sb, options);
  return filtered.slice(options.offset, options.offset + options.limit);
}

async function loadPhotoSpeciesIds(
  sb: SupabaseClient,
  speciesIds: string[],
): Promise<Set<string>> {
  const found = new Set<string>();
  for (let i = 0; i < speciesIds.length; i += MEDIA_ID_CHUNK) {
    const chunk = speciesIds.slice(i, i + MEDIA_ID_CHUNK);
    const rows = await fetchAllRows<{
      species_id: string;
      media_type: string | null;
      url: string | null;
    }>((from, to) =>
      sb
        .from("species_media")
        .select("species_id, media_type, url")
        .in("species_id", chunk)
        .range(from, to),
    );
    for (const row of rows) {
      if (
        PHOTO_MEDIA_TYPES.has((row.media_type ?? "").trim()) &&
        isUsableImageUrl(row.url)
      ) {
        found.add(row.species_id);
      }
    }
  }
  return found;
}

function missCsvPath(): string {
  return resolve(process.cwd(), "logs", "media-misses.csv");
}

async function loadRetrySpecies(
  sb: SupabaseClient,
  options: CliOptions,
): Promise<{ species: SpeciesRow[]; resolvedIds: string[] }> {
  const scoped = await loadScopedSpecies(sb, options);
  const scopedById = new Map(scoped.map((row) => [row.id, row]));
  let candidates: SpeciesRow[];

  if (options.onlyMissingMedia) {
    candidates = scoped;
  } else {
    const gapRows = await fetchAllRows<GapRow>((from, to) =>
      sb
        .from("species_media_gaps")
        .select("species_id, scientific_name, status")
        .order("scientific_name", { ascending: true })
        .order("species_id", { ascending: true })
        .range(from, to),
    );
    const gapIds = gapRows
      .filter((row) => (row.status ?? "missing") !== "resolved")
      .map((row) => row.species_id);
    const csvIds = existsSync(missCsvPath())
      ? parseMissCsv(readFileSync(missCsvPath(), "utf8")).map((row) => row.speciesId)
      : [];
    const wanted = new Set([...gapIds, ...csvIds]);
    candidates = scoped.filter((row) => wanted.has(row.id));
    for (const row of gapRows) {
      if (!wanted.has(row.species_id) || scopedById.has(row.species_id)) continue;
      if ((row.status ?? "missing") === "resolved") continue;
      candidates.push({
        id: row.species_id,
        scientific_name: row.scientific_name,
      });
    }
    candidates.sort((a, b) =>
      a.scientific_name.localeCompare(b.scientific_name, "en") || a.id.localeCompare(b.id),
    );
  }

  const withPhoto = await loadPhotoSpeciesIds(
    sb,
    candidates.map((row) => row.id),
  );
  const resolvedIds = candidates
    .filter((row) => withPhoto.has(row.id))
    .map((row) => row.id);
  const missing = candidates.filter((row) => !withPhoto.has(row.id));
  return {
    species: missing.slice(options.offset, options.offset + options.limit),
    resolvedIds,
  };
}

function sleep(ms: number) {
  return new Promise((resolveSleep) => setTimeout(resolveSleep, ms));
}

function requireEnv(name: "SUPABASE_URL" | "SUPABASE_SERVICE_ROLE_KEY"): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`${name} fehlt in der Umgebung`);
  }
  return value;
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
  if (response.status === 429 && attempt + 1 < MAX_FETCH_ATTEMPTS) {
    const wait = retryWaitMs(response, attempt);
    console.warn(`HTTP 429 für ${url} · warte ${wait} ms`);
    await sleep(wait);
    return fetchJson(url, attempt + 1);
  }
  if (!response.ok) {
    throw new Error(`HTTP ${response.status} für ${url}`);
  }
  return response.json();
}

async function findInatTaxonId(name: string): Promise<number | null> {
  const url = new URL("https://api.inaturalist.org/v1/taxa");
  url.searchParams.set("q", name);
  url.searchParams.set("rank", "species,hybrid");
  url.searchParams.set("per_page", "8");
  const payload = (await fetchJson(url.toString())) as {
    results?: { id: number; name?: string; matched_term?: string }[];
  };
  await sleep(inatSleepMs);
  const needle = name.trim().toLowerCase();
  const hit =
    payload.results?.find((row) => row.name?.trim().toLowerCase() === needle) ??
    payload.results?.[0];
  return hit?.id ?? null;
}

async function findInatPhoto(name: string): Promise<MediaHit | null> {
  const taxonId = await findInatTaxonId(name);
  if (!taxonId) return null;

  const url = new URL("https://api.inaturalist.org/v1/observations");
  url.searchParams.set("taxon_id", String(taxonId));
  url.searchParams.set("quality_grade", "research");
  url.searchParams.set("photos", "true");
  url.searchParams.set("photo_license", "cc0,cc-by,cc-by-sa");
  url.searchParams.set("per_page", "12");
  url.searchParams.set("order_by", "votes");
  const payload = (await fetchJson(url.toString())) as {
    results?: {
      id: number;
      uri?: string;
      tags?: string[] | null;
      photos?: {
        id: number;
        license_code?: string | null;
        attribution?: string | null;
        url?: string | null;
      }[];
    }[];
  };
  await sleep(inatSleepMs);

  const weakTag =
    /\b(insect|insects|caterpillar|larva|larvae|leaf|leaves|foliage)\b/i;
  const ranked = [...(payload.results ?? [])].sort((a, b) => {
    const aWeak = (a.tags ?? []).some((tag) => weakTag.test(tag)) ? 1 : 0;
    const bWeak = (b.tags ?? []).some((tag) => weakTag.test(tag)) ? 1 : 0;
    return aWeak - bWeak;
  });
  for (const observation of ranked) {
    if ((observation.tags ?? []).some((tag) => weakTag.test(tag))) continue;
    for (const photo of observation.photos ?? []) {
      const license = normalizeInatLicense(photo.license_code);
      const photoUrl = photo.url?.trim();
      if (!license || !photoUrl || !photo.id) continue;
      const tagText = (observation.tags ?? []).filter(Boolean).join(" ");
      return {
        url: mediumInatUrl(photoUrl),
        source: "inaturalist",
        sourceType: "inaturalist",
        sourceName: "iNaturalist",
        sourceUrl:
          observation.uri ||
          `https://www.inaturalist.org/observations/${observation.id}`,
        externalId: String(photo.id),
        license,
        licenseUrl: inatLicenseUrl(license),
        attribution: photo.attribution?.trim() || "iNaturalist",
        caption: tagText ? `${name} · ${tagText}` : name,
        needsReview: false,
      };
    }
  }
  return null;
}

async function findGbifPhoto(name: string): Promise<MediaHit | null> {
  const matchUrl = new URL("https://api.gbif.org/v1/species/match");
  matchUrl.searchParams.set("name", name);
  matchUrl.searchParams.set("rank", "SPECIES");
  const match = (await fetchJson(matchUrl.toString())) as {
    usageKey?: number;
    speciesKey?: number;
    canonicalName?: string;
    matchType?: string;
  };
  await sleep(gbifSleepMs);

  const taxonKey = match.speciesKey ?? match.usageKey;
  if (!taxonKey || match.matchType === "NONE") return null;

  const url = new URL("https://api.gbif.org/v1/occurrence/search");
  url.searchParams.set("taxonKey", String(taxonKey));
  url.searchParams.set("mediaType", "StillImage");
  url.searchParams.set("limit", "50");
  const payload = (await fetchJson(url.toString())) as {
    results?: {
      key?: number;
      references?: string;
      media?: {
        type?: string;
        identifier?: string;
        references?: string;
        creator?: string;
        rightsHolder?: string;
        license?: string;
        publisher?: string;
      }[];
    }[];
  };
  await sleep(gbifSleepMs);

  for (const occurrence of payload.results ?? []) {
    for (const media of occurrence.media ?? []) {
      if ((media.type ?? "StillImage") !== "StillImage") continue;
      const photoUrl = media.identifier?.trim();
      const license = normalizeOpenLicense(media.license);
      const attribution = completeAttribution(media.creator || media.rightsHolder);
      const sourceUrl = completeSourceUrl(
        media.references || occurrence.references || (occurrence.key
          ? `https://www.gbif.org/occurrence/${occurrence.key}`
          : null),
      );
      if (!photoUrl || !license || !attribution || !sourceUrl) continue;
      if (!isUsableImageUrl(photoUrl)) continue;
      return {
        url: photoUrl,
        source: "gbif",
        sourceType: "gbif",
        sourceName: media.publisher?.trim() || "GBIF",
        sourceUrl,
        externalId: String(occurrence.key ?? photoUrl),
        license: license.license,
        licenseUrl: license.licenseUrl,
        attribution,
        caption: name,
        needsReview: false,
      };
    }
  }
  return null;
}

async function findWikimediaPhoto(name: string): Promise<MediaHit | null> {
  const url = new URL("https://commons.wikimedia.org/w/api.php");
  url.searchParams.set("action", "query");
  url.searchParams.set("format", "json");
  url.searchParams.set("origin", "*");
  url.searchParams.set("generator", "search");
  url.searchParams.set("gsrsearch", `${name} fruit`);
  url.searchParams.set("gsrnamespace", "6");
  url.searchParams.set("gsrlimit", "8");
  url.searchParams.set("prop", "imageinfo");
  url.searchParams.set("iiprop", "url|mime|extmetadata");
  const payload = (await fetchJson(url.toString())) as {
    query?: {
      pages?: Record<
        string,
        {
          pageid?: number;
          title?: string;
          imageinfo?: {
            url?: string;
            mime?: string;
            descriptionurl?: string;
            extmetadata?: Record<string, { value?: string }>;
          }[];
        }
      >;
    };
  };
  await sleep(wikiSleepMs);

  const pages = Object.values(payload.query?.pages ?? {});
  for (const page of pages) {
    const info = page.imageinfo?.[0];
    const mime = info?.mime ?? "";
    if (!info?.url || !mime.startsWith("image/")) continue;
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
    return {
      url: info.url,
      source: "wikimedia",
      sourceType: "wikimedia",
      sourceName: "Wikimedia Commons",
      sourceUrl,
      externalId: String(page.pageid ?? page.title ?? info.url),
      license: licenseInfo.license,
      licenseUrl:
        completeSourceUrl(stripHtml(info.extmetadata?.LicenseUrl?.value)) ||
        licenseInfo.licenseUrl,
      attribution,
      caption: name,
      needsReview: true,
    };
  }
  return null;
}

async function loadSynonyms(
  sb: SupabaseClient,
  speciesIds: string[],
): Promise<Map<string, string[]>> {
  const map = new Map<string, string[]>();
  if (speciesIds.length === 0) return map;
  const { data, error } = await sb
    .from("taxonomic_synonyms")
    .select("species_id, synonym_name")
    .in("species_id", speciesIds);
  if (error) throw new Error(`Synonyme laden fehlgeschlagen: ${error.message}`);
  for (const row of data ?? []) {
    const name = String(row.synonym_name ?? "").trim();
    if (!name) continue;
    const list = map.get(row.species_id as string) ?? [];
    if (!list.includes(name)) list.push(name);
    map.set(row.species_id as string, list);
  }
  return map;
}

async function upsertMedia(
  sb: SupabaseClient,
  speciesId: string,
  hit: MediaHit,
  isCover: boolean,
) {
  const row = {
    species_id: speciesId,
    media_type: "fruit",
    url: hit.url,
    caption: hit.caption,
    alt_text: hit.caption,
    sort_order: 0,
    is_primary: isCover,
    is_cover: isCover,
    source: hit.source,
    source_type: hit.sourceType,
    source_name: hit.sourceName,
    source_url: hit.sourceUrl,
    external_id: hit.externalId,
    license: hit.license,
    license_url: hit.licenseUrl,
    attribution: hit.attribution,
    needs_review: hit.needsReview,
  };

  const existing = await sb
    .from("species_media")
    .select("id")
    .eq("species_id", speciesId)
    .eq("media_type", "fruit")
    .eq("source", hit.source)
    .eq("external_id", hit.externalId)
    .maybeSingle();
  if (existing.error) {
    throw new Error(`Medien-Lookup fehlgeschlagen: ${existing.error.message}`);
  }
  const payload =
    sourceTypeColumnAvailable === false
      ? (({ source_type: _sourceType, ...rest }) => rest)(row)
      : row;

  if (existing.data?.id) {
    const updated = await writeMediaRow(sb, payload, existing.data.id);
    if (updated) return;
  } else {
    const inserted = await writeMediaRow(sb, payload);
    if (inserted) return;
  }
}

async function writeMediaRow(
  sb: SupabaseClient,
  payload: Record<string, unknown>,
  existingId?: string,
): Promise<boolean> {
  const write = existingId
    ? sb.from("species_media").update(payload).eq("id", existingId)
    : sb.from("species_media").insert(payload);
  const result = await write;
  if (!result.error) {
    if ("source_type" in payload) sourceTypeColumnAvailable = true;
    return true;
  }
  if (
    "source_type" in payload &&
    /source_type/i.test(result.error.message)
  ) {
    sourceTypeColumnAvailable = false;
    const { source_type: _sourceType, ...withoutType } = payload;
    return writeMediaRow(sb, withoutType, existingId);
  }
  throw new Error(
    existingId
      ? `Medien-Update fehlgeschlagen: ${result.error.message}`
      : `Medien-Insert fehlgeschlagen: ${result.error.message}`,
  );
}

function csvCell(value: string | number): string {
  const text = String(value);
  if (/[",\n\r]/.test(text)) return `"${text.replaceAll('"', '""')}"`;
  return text;
}

function parseMissCsv(raw: string): MediaMiss[] {
  const lines = raw.split(/\r?\n/).filter((line) => line.trim());
  if (lines.length <= 1) return [];
  return lines.slice(1).flatMap((line) => {
    const cells: string[] = [];
    let current = "";
    let quoted = false;
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      if (quoted) {
        if (ch === '"' && line[i + 1] === '"') {
          current += '"';
          i += 1;
        } else if (ch === '"') {
          quoted = false;
        } else {
          current += ch;
        }
      } else if (ch === '"') {
        quoted = true;
      } else if (ch === ",") {
        cells.push(current);
        current = "";
      } else {
        current += ch;
      }
    }
    cells.push(current);
    const [speciesId, scientificName, offsetRaw] = cells;
    const offset = Number(offsetRaw);
    if (!speciesId || !scientificName || !Number.isFinite(offset)) return [];
    return [{ speciesId, scientificName, offset }];
  });
}

function writeMissCsv(processedIds: Set<string>, misses: MediaMiss[]) {
  const dir = resolve(process.cwd(), "logs");
  const file = missCsvPath();
  mkdirSync(dir, { recursive: true });
  const previous = existsSync(file) ? parseMissCsv(readFileSync(file, "utf8")) : [];
  const kept = previous.filter((row) => !processedIds.has(row.speciesId));
  const merged = [...kept, ...misses];
  const body = [
    "species_id,scientific_name,offset",
    ...merged.map(
      (row) =>
        `${csvCell(row.speciesId)},${csvCell(row.scientificName)},${csvCell(row.offset)}`,
    ),
  ].join("\n");
  writeFileSync(file, `${body}\n`, "utf8");
}

function gapPayload(
  speciesId: string,
  scientificName: string,
  notes?: string | null,
  allowWikimediaFallback = false,
  skipInaturalist = false,
) {
  const checkedSources = [
    ...(skipInaturalist ? [] : ["inaturalist"]),
    "gbif",
    ...(allowWikimediaFallback ? ["wikimedia"] : []),
  ];
  const payload: {
    species_id: string;
    scientific_name: string;
    status: "missing";
    checked_sources: string[];
    last_checked_at: string;
    notes?: string | null;
  } = {
    species_id: speciesId,
    scientific_name: scientificName,
    status: "missing",
    checked_sources: checkedSources,
    last_checked_at: new Date().toISOString(),
  };
  if (notes !== undefined) payload.notes = notes;
  return payload;
}

async function upsertMediaGap(
  sb: SupabaseClient,
  speciesId: string,
  scientificName: string,
  allowWikimediaFallback = false,
  skipInaturalist = false,
) {
  const existing = await sb
    .from("species_media_gaps")
    .select("*")
    .eq("species_id", speciesId)
    .maybeSingle();
  if (existing.error) {
    throw new Error(`Gap-Lookup fehlgeschlagen: ${existing.error.message}`);
  }

  const notes =
    existing.data && "notes" in existing.data
      ? ((existing.data as GapRow).notes ?? null)
      : undefined;
  const payload = gapPayload(
    speciesId,
    scientificName,
    notes,
    allowWikimediaFallback,
    skipInaturalist,
  );

  if (!existing.data) {
    const inserted = await sb.from("species_media_gaps").insert(payload);
    if (inserted.error) {
      throw new Error(`Gap-Insert fehlgeschlagen: ${inserted.error.message}`);
    }
    return;
  }

  const updated = await sb
    .from("species_media_gaps")
    .update({
      scientific_name: payload.scientific_name,
      status: payload.status,
      checked_sources: payload.checked_sources,
      last_checked_at: payload.last_checked_at,
    })
    .eq("species_id", speciesId);
  if (!updated.error) return;

  if (!updated.error.message.includes("updated_at")) {
    throw new Error(`Gap-Update fehlgeschlagen: ${updated.error.message}`);
  }

  const removed = await sb
    .from("species_media_gaps")
    .delete()
    .eq("species_id", speciesId);
  if (removed.error) {
    throw new Error(`Gap-Neuaufbau fehlgeschlagen: ${removed.error.message}`);
  }
  const rebuilt = await sb.from("species_media_gaps").insert(payload);
  if (rebuilt.error) {
    throw new Error(`Gap-Insert fehlgeschlagen: ${rebuilt.error.message}`);
  }
}

async function clearMediaGap(sb: SupabaseClient, speciesId: string) {
  const { error } = await sb.from("species_media_gaps").delete().eq("species_id", speciesId);
  if (error) {
    throw new Error(`Gap-Löschen fehlgeschlagen: ${error.message}`);
  }
}

async function speciesHasCover(sb: SupabaseClient, speciesId: string): Promise<boolean> {
  const { data, error } = await sb
    .from("species_media")
    .select("id")
    .eq("species_id", speciesId)
    .or("is_cover.eq.true,is_primary.eq.true")
    .limit(1);
  if (error) throw new Error(`Cover-Prüfung fehlgeschlagen: ${error.message}`);
  return (data ?? []).length > 0;
}

async function resolveHit(
  scientificName: string,
  synonyms: string[],
  allowWikimediaFallback: boolean,
  skipInaturalist: boolean,
): Promise<MediaHit | null> {
  const names = [scientificName, ...synonyms.filter((name) => name !== scientificName)];
  if (!skipInaturalist) {
    for (const name of names) {
      try {
        const hit = await findInatPhoto(name);
        if (hit) return hit;
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        console.warn(`iNaturalist ${name}: ${message}`);
        await sleep(inatSleepMs);
      }
    }
  }
  for (const name of names) {
    try {
      const hit = await findGbifPhoto(name);
      if (hit) return hit;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.warn(`GBIF ${name}: ${message}`);
      await sleep(gbifSleepMs);
    }
  }
  if (!allowWikimediaFallback) return null;
  try {
    return await findWikimediaPhoto(scientificName);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn(`Wikimedia ${scientificName}: ${message}`);
    await sleep(wikiSleepMs);
    return null;
  }
}

async function main() {
  loadEnvFiles();
  const options = parseArgs(process.argv.slice(2));
  const retryMode = isRetryMode(options);
  if (retryMode) {
    inatSleepMs = RETRY_INAT_SLEEP_MS;
    gbifSleepMs = RETRY_GBIF_SLEEP_MS;
    wikiSleepMs = RETRY_WIKI_SLEEP_MS;
  }
  const sb = createClient(requireEnv("SUPABASE_URL"), requireEnv("SUPABASE_SERVICE_ROLE_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  let species: SpeciesRow[];
  try {
    if (retryMode) {
      const retry = await loadRetrySpecies(sb, options);
      if (retry.resolvedIds.length > 0) {
        const gapRows = await fetchAllRows<{ species_id: string }>((from, to) =>
          sb
            .from("species_media_gaps")
            .select("species_id")
            .in("species_id", retry.resolvedIds.slice(0, 50))
            .range(from, to),
        );
        const resolvedGapIds = new Set(gapRows.map((row) => row.species_id));
        for (let i = 50; i < retry.resolvedIds.length; i += 50) {
          const chunk = retry.resolvedIds.slice(i, i + 50);
          const extra = await fetchAllRows<{ species_id: string }>((from, to) =>
            sb
              .from("species_media_gaps")
              .select("species_id")
              .in("species_id", chunk)
              .range(from, to),
          );
          for (const row of extra) resolvedGapIds.add(row.species_id);
        }
        for (const speciesId of resolvedGapIds) {
          await clearMediaGap(sb, speciesId);
        }
        if (resolvedGapIds.size > 0) {
          console.log(
            `${resolvedGapIds.size} Gap-Einträge mit vorhandenem Foto übersprungen.`,
          );
        }
      }
      species = retry.species;
    } else {
      species = await loadTargetSpecies(sb, options);
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new Error(`Arten laden fehlgeschlagen: ${message}`);
  }
  const synonyms = await loadSynonyms(
    sb,
    species.map((row) => row.id),
  );

  let found = 0;
  let missed = 0;
  const processedIds = new Set<string>();
  const misses: MediaMiss[] = [];
  for (const row of species) {
    processedIds.add(row.id);
    const hit = await resolveHit(
      row.scientific_name,
      synonyms.get(row.id) ?? [],
      options.allowWikimediaFallback,
      options.skipInaturalist,
    );
    if (!hit) {
      missed += 1;
      await upsertMediaGap(
        sb,
        row.id,
        row.scientific_name,
        options.allowWikimediaFallback,
        options.skipInaturalist,
      );
      misses.push({
        speciesId: row.id,
        scientificName: row.scientific_name,
        offset: options.offset,
      });
      console.log(`— ${row.scientific_name}: kein freies Fruchtfoto`);
      continue;
    }
    const isCover = !(await speciesHasCover(sb, row.id));
    await upsertMedia(sb, row.id, hit, isCover);
    await clearMediaGap(sb, row.id);
    found += 1;
    console.log(
      `✓ ${row.scientific_name}: ${hit.source} ${hit.license}${hit.needsReview ? " · Review" : ""}`,
    );
  }

  writeMissCsv(processedIds, misses);

  console.log(
    `Fertig. Offset ${options.offset}, Limit ${options.limit}, Treffer ${found}, ohne Foto ${missed}.` +
      `${options.includeSeed ? " · inkl. seed" : ""}` +
      `${options.includeUnprofiled ? " · inkl. ohne Profil" : ""}` +
      `${options.retryGaps ? " · retry-gaps" : ""}` +
      `${options.onlyMissingMedia ? " · only-missing-media" : ""}` +
      `${options.allowWikimediaFallback ? " · wikimedia-fallback" : ""}` +
      `${options.skipInaturalist ? " · skip-inaturalist" : ""}`,
  );
}

main().catch((err: unknown) => {
  const message = err instanceof Error ? err.message : String(err);
  console.error(message);
  process.exitCode = 1;
});
