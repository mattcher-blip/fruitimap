/**
 * Übernimmt geprüfte Frucht-Kandidaten als aktives Artfoto.
 * Liest species_media_audit mit status candidate_ok, wählt pro Art den besten
 * Treffer und aktualisiert species_media. Die Audit-Historie bleibt erhalten.
 *
 *   npx tsx scripts/promote-fruit-candidates.ts --dry-run
 *   npx tsx scripts/promote-fruit-candidates.ts --limit 25
 *
 * Vorher 009 und 010_species_media_audit_promote_status.sql anwenden.
 * Env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
 */

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const ID_IN_CHUNK = 50;
const PHOTO_MEDIA_TYPES = ["fruit", "image", "illustration"] as const;
const CATEGORY_RANK: Record<string, number> = {
  fruit_close_up: 0,
  cut_fruit: 1,
  fruit_on_tree: 2,
};

type CliOptions = {
  limit: number | null;
  dryRun: boolean;
  help: boolean;
};

type CandidateRow = {
  id: string;
  species_id: string;
  image_url: string;
  category: string | null;
  fruit_score: number | null;
  checked_at: string | null;
  candidate_source: string | null;
  candidate_external_id: string | null;
  candidate_source_url: string | null;
  candidate_license: string | null;
  candidate_license_url: string | null;
  candidate_attribution: string | null;
  candidate_caption: string | null;
};

type MediaRow = {
  id: string;
  species_id: string;
  media_type: string;
  url: string;
  is_cover: boolean | null;
  is_primary: boolean | null;
  needs_review: boolean | null;
  source: string | null;
  external_id: string | null;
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
  let limit: number | null = null;
  let dryRun = false;
  let help = false;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = argv[i + 1];
    if (arg === "--help" || arg === "-h") help = true;
    else if (arg === "--dry-run") dryRun = true;
    else if (arg === "--limit" && next) {
      limit = Number(next);
      i += 1;
    } else if (arg.startsWith("--limit=")) {
      limit = Number(arg.slice("--limit=".length));
    } else {
      throw new Error(`Unbekanntes Argument: ${arg}`);
    }
  }
  if (limit !== null && (!Number.isInteger(limit) || limit < 1)) {
    throw new Error("--limit muss eine ganze Zahl >= 1 sein");
  }
  return { limit, dryRun, help };
}

function printHelp() {
  console.log(`Übernimmt candidate_ok-Kandidaten als aktives Fruchtfoto

  npx tsx scripts/promote-fruit-candidates.ts --dry-run
  npx tsx scripts/promote-fruit-candidates.ts --limit 25

  --limit     Anzahl Arten (Standard: alle mit candidate_ok)
  --dry-run   Auswahl nur ausgeben, species_media und Audit-Status unverändert lassen
`);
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

function isPhotoMediaType(mediaType: string | null | undefined): boolean {
  return PHOTO_MEDIA_TYPES.includes(
    (mediaType ?? "") as (typeof PHOTO_MEDIA_TYPES)[number],
  );
}

function categoryRank(category: string | null): number {
  if (!category) return 9;
  return CATEGORY_RANK[category] ?? 8;
}

function compareCandidates(a: CandidateRow, b: CandidateRow): number {
  const score = (b.fruit_score ?? -1) - (a.fruit_score ?? -1);
  if (score !== 0) return score;
  const category = categoryRank(a.category) - categoryRank(b.category);
  if (category !== 0) return category;
  const checked = (b.checked_at ?? "").localeCompare(a.checked_at ?? "");
  if (checked !== 0) return checked;
  return a.id.localeCompare(b.id);
}

function sourceName(source: string | null): string {
  if (source === "inaturalist") return "iNaturalist";
  if (source === "wikimedia") return "Wikimedia Commons";
  if (source === "gbif") return "GBIF";
  return source?.trim() || "unknown";
}

function pickActiveMedia(rows: MediaRow[]): MediaRow | null {
  const usable = rows.filter(
    (row) => isPhotoMediaType(row.media_type) && isUsableImageUrl(row.url),
  );
  if (usable.length === 0) return null;
  return [...usable].sort((a, b) => {
    const review = Number(a.needs_review === true) - Number(b.needs_review === true);
    if (review !== 0) return review;
    const cover =
      Number(!(a.is_cover || a.is_primary)) - Number(!(b.is_cover || b.is_primary));
    if (cover !== 0) return cover;
    return a.id.localeCompare(b.id);
  })[0];
}

async function ensureAuditTable(sb: SupabaseClient) {
  const probe = await sb.from("species_media_audit").select("id, status").limit(1);
  if (probe.error) {
    throw new Error(
      `Audit-Tabelle fehlt oder ist nicht erreichbar: ${probe.error.message}. ` +
        "Bitte supabase/migrations/009_species_media_audit.sql anwenden.",
    );
  }
}

async function loadCandidateOk(sb: SupabaseClient): Promise<CandidateRow[]> {
  return fetchAllRows<CandidateRow>((from, to) =>
    sb
      .from("species_media_audit")
      .select(
        "id, species_id, image_url, category, fruit_score, checked_at, candidate_source, candidate_external_id, candidate_source_url, candidate_license, candidate_license_url, candidate_attribution, candidate_caption",
      )
      .eq("status", "candidate_ok")
      .is("media_id", null)
      .order("species_id", { ascending: true })
      .order("id", { ascending: true })
      .range(from, to),
  );
}

async function loadSpeciesNames(
  sb: SupabaseClient,
  speciesIds: string[],
): Promise<Map<string, string>> {
  const names = new Map<string, string>();
  for (let i = 0; i < speciesIds.length; i += ID_IN_CHUNK) {
    const chunk = speciesIds.slice(i, i + ID_IN_CHUNK);
    const { data, error } = await sb.from("species").select("id, scientific_name").in("id", chunk);
    if (error) throw new Error(`Arten laden fehlgeschlagen: ${error.message}`);
    for (const row of data ?? []) {
      names.set(row.id as string, row.scientific_name as string);
    }
  }
  return names;
}

async function loadSpeciesMedia(sb: SupabaseClient, speciesId: string): Promise<MediaRow[]> {
  const { data, error } = await sb
    .from("species_media")
    .select("id, species_id, media_type, url, is_cover, is_primary, needs_review, source, external_id")
    .eq("species_id", speciesId);
  if (error) throw new Error(`Medien laden fehlgeschlagen: ${error.message}`);
  return (data ?? []) as MediaRow[];
}

function mediaPayload(candidate: CandidateRow): Record<string, unknown> {
  const source = candidate.candidate_source?.trim() || null;
  const caption = candidate.candidate_caption?.trim() || null;
  return {
    media_type: "fruit",
    url: candidate.image_url.trim(),
    caption,
    alt_text: caption,
    sort_order: 0,
    is_primary: true,
    is_cover: true,
    source,
    source_type: source,
    source_name: sourceName(source),
    source_url: candidate.candidate_source_url?.trim() || null,
    external_id: candidate.candidate_external_id?.trim() || null,
    license: candidate.candidate_license?.trim() || null,
    license_url: candidate.candidate_license_url?.trim() || null,
    attribution: candidate.candidate_attribution?.trim() || null,
    needs_review: false,
  };
}

async function unsetOtherCovers(
  sb: SupabaseClient,
  speciesId: string,
  keepId: string,
) {
  const { error } = await sb
    .from("species_media")
    .update({ is_cover: false, is_primary: false })
    .eq("species_id", speciesId)
    .neq("id", keepId)
    .or("is_cover.eq.true,is_primary.eq.true");
  if (error) throw new Error(`Cover-Reset fehlgeschlagen: ${error.message}`);
}

async function writeActiveMedia(
  sb: SupabaseClient,
  speciesId: string,
  candidate: CandidateRow,
): Promise<string> {
  const media = await loadSpeciesMedia(sb, speciesId);
  const source = candidate.candidate_source?.trim() || null;
  const externalId = candidate.candidate_external_id?.trim() || null;
  const existingMatch =
    source && externalId
      ? media.find((row) => row.source === source && row.external_id === externalId)
      : undefined;
  const active = existingMatch ?? pickActiveMedia(media);
  const payload = { species_id: speciesId, ...mediaPayload(candidate) };

  if (active) {
    const updated = await sb.from("species_media").update(payload).eq("id", active.id);
    if (updated.error) throw new Error(`Medien-Update fehlgeschlagen: ${updated.error.message}`);
    await unsetOtherCovers(sb, speciesId, active.id);
    return active.id;
  }

  const inserted = await sb.from("species_media").insert(payload).select("id").single();
  if (inserted.error || !inserted.data?.id) {
    throw new Error(`Medien-Insert fehlgeschlagen: ${inserted.error?.message ?? "ohne ID"}`);
  }
  await unsetOtherCovers(sb, speciesId, inserted.data.id as string);
  return inserted.data.id as string;
}

async function markAuditStatus(
  sb: SupabaseClient,
  ids: string[],
  status: "promoted" | "superseded",
) {
  if (ids.length === 0) return;
  const { error } = await sb.from("species_media_audit").update({ status }).in("id", ids);
  if (error) {
    throw new Error(
      `Audit-Status ${status} fehlgeschlagen: ${error.message}. ` +
        "Bitte supabase/migrations/010_species_media_audit_promote_status.sql anwenden.",
    );
  }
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

  const candidates = (await loadCandidateOk(sb)).filter((row) => isUsableImageUrl(row.image_url));
  const bySpecies = new Map<string, CandidateRow[]>();
  for (const row of candidates) {
    const list = bySpecies.get(row.species_id) ?? [];
    list.push(row);
    bySpecies.set(row.species_id, list);
  }

  const speciesIds = [...bySpecies.keys()].sort();
  const selectedIds = options.limit === null ? speciesIds : speciesIds.slice(0, options.limit);
  const names = await loadSpeciesNames(sb, selectedIds);

  console.log(
    `Promote · ${selectedIds.length} von ${speciesIds.length} Arten mit candidate_ok` +
      `${options.limit !== null ? ` · Limit ${options.limit}` : ""}` +
      `${options.dryRun ? " · dry-run" : ""}`,
  );

  let promoted = 0;
  let skipped = 0;
  let failed = 0;

  for (const speciesId of selectedIds) {
    const scientificName = names.get(speciesId) ?? speciesId;
    const group = [...(bySpecies.get(speciesId) ?? [])].sort(compareCandidates);
    const winner = group[0];
    if (!winner) {
      skipped += 1;
      console.log(`übersprungen · ${scientificName} · kein gültiger candidate_ok`);
      continue;
    }
    if (!winner.candidate_source || !winner.candidate_license) {
      skipped += 1;
      console.log(`übersprungen · ${scientificName} · Quelle oder Lizenz fehlt`);
      continue;
    }

    const extras = group.slice(1);
    try {
      console.log(
        `${options.dryRun ? "würde promote" : "promote"} · ${scientificName} · ` +
          `${winner.category ?? "ohne Kategorie"} · score ${winner.fruit_score ?? "?"} · ` +
          `${winner.candidate_source} · ${winner.candidate_license} · ${winner.image_url}` +
          `${extras.length ? ` · superseded ${extras.length}` : ""}`,
      );
      if (!options.dryRun) {
        await writeActiveMedia(sb, speciesId, winner);
        await markAuditStatus(sb, [winner.id], "promoted");
        await markAuditStatus(
          sb,
          extras.map((row) => row.id),
          "superseded",
        );
      }
      promoted += 1;
    } catch (err) {
      failed += 1;
      const message = err instanceof Error ? err.message : String(err);
      console.error(`fehler · ${scientificName} · ${message}`);
    }
  }

  console.log(
    `fertig · promoted ${promoted} · übersprungen ${skipped} · fehler ${failed}` +
      `${options.dryRun ? " · dry-run" : ""}`,
  );
  if (failed > 0) process.exitCode = 1;
}

main().catch((err) => {
  const message = err instanceof Error ? err.message : String(err);
  console.error(message);
  process.exitCode = 1;
});
