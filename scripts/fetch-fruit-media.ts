/**
 * Batch: Fruchtfotos nach species_media.
 * Reihenfolge: iNaturalist (research, CC0/CC-BY/CC-BY-SA), Synonyme, dann Wikimedia Commons.
 *
 *   npx tsx scripts/fetch-fruit-media.ts --limit 25 --offset 0
 *   npx tsx scripts/fetch-fruit-media.ts --include-seed --include-unprofiled
 */

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const INAT_SLEEP_MS = 1100;
const WIKI_SLEEP_MS = 400;
const USER_AGENT = "Fruitimap/0.1 (fruit-media batch; educational catalog)";
const ALLOWED_INAT_LICENSES = new Set(["cc0", "cc-by", "cc-by-sa"]);

type CliOptions = {
  limit: number;
  offset: number;
  includeSeed: boolean;
  includeUnprofiled: boolean;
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
  source: "inaturalist" | "wikimedia";
  sourceName: string;
  sourceUrl: string;
  externalId: string;
  license: string;
  licenseUrl: string | null;
  attribution: string;
  caption: string | null;
  needsReview: boolean;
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
  let limit = 25;
  let offset = 0;
  let includeSeed = false;
  let includeUnprofiled = false;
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
  };
}

function fruitUsedParts(includeSeed: boolean): string[] {
  return includeSeed ? ["fruit", "aril", "seed"] : ["fruit", "aril"];
}

function usedPartsMatch(parts: string[] | null | undefined, allowed: string[]): boolean {
  const set = new Set((parts ?? []).map((part) => part.trim().toLowerCase()));
  return allowed.some((part) => set.has(part));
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

async function loadTargetSpecies(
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

  const filtered = species.filter((row) => {
    const parts = profileBySpecies.get(row.id);
    if (!parts) return options.includeUnprofiled;
    return usedPartsMatch(parts, allowed);
  });

  return filtered.slice(options.offset, options.offset + options.limit);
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

function commonsLicenseAllowed(shortName: string): boolean {
  const value = shortName.toUpperCase();
  if (!value) return false;
  if (/\bNC\b|\bND\b|NONCOMMERCIAL|NO DERIV/.test(value)) return false;
  return (
    value.includes("CC0") ||
    value.includes("CC BY-SA") ||
    value.includes("CC-BY-SA") ||
    value.includes("CC BY") ||
    value.includes("CC-BY") ||
    value.includes("PUBLIC DOMAIN") ||
    value === "PD"
  );
}

function mediumInatUrl(url: string): string {
  return url.replace("/square.", "/medium.").replace("/thumb.", "/medium.");
}

async function fetchJson(url: string): Promise<unknown> {
  const response = await fetch(url, {
    headers: {
      Accept: "application/json",
      "User-Agent": USER_AGENT,
    },
  });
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
  await sleep(INAT_SLEEP_MS);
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
      photos?: {
        id: number;
        license_code?: string | null;
        attribution?: string | null;
        url?: string | null;
      }[];
    }[];
  };
  await sleep(INAT_SLEEP_MS);

  for (const observation of payload.results ?? []) {
    for (const photo of observation.photos ?? []) {
      const license = normalizeInatLicense(photo.license_code);
      const photoUrl = photo.url?.trim();
      if (!license || !photoUrl || !photo.id) continue;
      return {
        url: mediumInatUrl(photoUrl),
        source: "inaturalist",
        sourceName: "iNaturalist",
        sourceUrl:
          observation.uri ||
          `https://www.inaturalist.org/observations/${observation.id}`,
        externalId: String(photo.id),
        license,
        licenseUrl: inatLicenseUrl(license),
        attribution: photo.attribution?.trim() || "iNaturalist",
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
  await sleep(WIKI_SLEEP_MS);

  const pages = Object.values(payload.query?.pages ?? {});
  for (const page of pages) {
    const info = page.imageinfo?.[0];
    const mime = info?.mime ?? "";
    if (!info?.url || !mime.startsWith("image/")) continue;
    const license = stripHtml(info.extmetadata?.LicenseShortName?.value);
    if (!commonsLicenseAllowed(license)) continue;
    const attribution =
      stripHtml(info.extmetadata?.Artist?.value) ||
      stripHtml(info.extmetadata?.Credit?.value) ||
      "Wikimedia Commons";
    return {
      url: info.url,
      source: "wikimedia",
      sourceName: "Wikimedia Commons",
      sourceUrl:
        info.descriptionurl ||
        `https://commons.wikimedia.org/wiki/${encodeURIComponent(page.title ?? "")}`,
      externalId: String(page.pageid ?? page.title ?? info.url),
      license,
      licenseUrl: stripHtml(info.extmetadata?.LicenseUrl?.value) || null,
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
  if (existing.data?.id) {
    const updated = await sb.from("species_media").update(row).eq("id", existing.data.id);
    if (updated.error) {
      throw new Error(`Medien-Update fehlgeschlagen: ${updated.error.message}`);
    }
    return;
  }
  const inserted = await sb.from("species_media").insert(row);
  if (inserted.error) {
    throw new Error(`Medien-Insert fehlgeschlagen: ${inserted.error.message}`);
  }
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
  const file = resolve(dir, "media-misses.csv");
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

async function upsertMediaGap(
  sb: SupabaseClient,
  speciesId: string,
  scientificName: string,
) {
  const { error } = await sb.from("species_media_gaps").upsert(
    {
      species_id: speciesId,
      scientific_name: scientificName,
      status: "missing",
      checked_sources: ["inaturalist", "wikimedia"],
      last_checked_at: new Date().toISOString(),
    },
    { onConflict: "species_id" },
  );
  if (error) {
    throw new Error(`Gap-Upsert fehlgeschlagen: ${error.message}`);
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
): Promise<MediaHit | null> {
  const names = [scientificName, ...synonyms.filter((name) => name !== scientificName)];
  for (const name of names) {
    try {
      const hit = await findInatPhoto(name);
      if (hit) return hit;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.warn(`iNaturalist ${name}: ${message}`);
      await sleep(INAT_SLEEP_MS);
    }
  }
  try {
    return await findWikimediaPhoto(scientificName);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn(`Wikimedia ${scientificName}: ${message}`);
    await sleep(WIKI_SLEEP_MS);
    return null;
  }
}

async function main() {
  loadEnvFiles();
  const options = parseArgs(process.argv.slice(2));
  const sb = createClient(requireEnv("SUPABASE_URL"), requireEnv("SUPABASE_SERVICE_ROLE_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  let species: SpeciesRow[];
  try {
    species = await loadTargetSpecies(sb, options);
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
    const hit = await resolveHit(row.scientific_name, synonyms.get(row.id) ?? []);
    if (!hit) {
      missed += 1;
      await upsertMediaGap(sb, row.id, row.scientific_name);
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
      `${options.includeUnprofiled ? " · inkl. ohne Profil" : ""}`,
  );
}

main().catch((err: unknown) => {
  const message = err instanceof Error ? err.message : String(err);
  console.error(message);
  process.exitCode = 1;
});
