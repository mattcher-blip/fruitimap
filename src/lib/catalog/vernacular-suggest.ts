import type { SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import {
  foldName,
  FUZZY_NAME_THRESHOLD,
  languageCodesForLocale,
  normalizeLanguageCode,
  trigramishScore,
} from "@/lib/vernacular-search";
import { fruitMediaDisplayUrl, PHOTO_MEDIA_TYPES } from "@/lib/fruit-media";
import { genusOutlookId } from "@/lib/book-pages";
import type { VernacularSuggestHit, VernacularSuggestResult } from "./types";

const DEFAULT_LIMIT = 12;
const ID_IN_CHUNK = 50;

type RankedHit = VernacularSuggestHit & {
  rank: number;
  trgm: number;
};

type SpeciesMeta = {
  scientific_name: string;
  genus: string;
  family: string;
};

function emptyResult(query: string, limit: number): VernacularSuggestResult {
  return {
    query,
    items: [],
    total: 0,
    limit,
    source: "demo",
  };
}

function escapeLike(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/%/g, "\\%").replace(/_/g, "\\_");
}

function nestedGenus(value: unknown): string {
  const genus = Array.isArray(value) ? value[0] : value;
  return (genus as { scientific_name?: string } | null)?.scientific_name ?? "";
}

function nestedFamily(value: unknown): string {
  const genus = Array.isArray(value) ? value[0] : value;
  const families = (genus as { families?: unknown } | null)?.families;
  const family = Array.isArray(families) ? families[0] : families;
  return (family as { scientific_name?: string } | null)?.scientific_name ?? "";
}

const SPECIES_META_SELECT =
  "id, scientific_name, genera!inner(scientific_name, families!inner(scientific_name))";

function betterHit(next: RankedHit, previous: RankedHit): boolean {
  if (next.rank !== previous.rank) return next.rank < previous.rank;
  if (next.is_preferred !== previous.is_preferred) return next.is_preferred;
  if (next.trgm !== previous.trgm) return next.trgm > previous.trgm;
  return next.matched_vernacular_name.localeCompare(previous.matched_vernacular_name, "en") < 0;
}

function keepBest(map: Map<string, RankedHit>, hit: RankedHit) {
  const previous = map.get(hit.species_id);
  if (!previous || betterHit(hit, previous)) map.set(hit.species_id, hit);
}

async function dropExcludedSuggestHits(
  sb: SupabaseClient,
  hits: VernacularSuggestHit[],
): Promise<VernacularSuggestHit[]> {
  const ids = [
    ...new Set(
      hits.filter((hit) => hit.kind !== "genus").map((hit) => hit.species_id),
    ),
  ];
  if (ids.length === 0) return hits;
  const { data, error } = await sb
    .from("species_profiles")
    .select("species_id")
    .in("species_id", ids)
    .eq("excluded", true);
  if (error) return hits;
  const excluded = new Set((data ?? []).map((row) => row.species_id as string));
  if (excluded.size === 0) return hits;
  return hits.filter((hit) => hit.kind === "genus" || !excluded.has(hit.species_id));
}

async function attachPhotos(
  sb: SupabaseClient,
  hits: VernacularSuggestHit[],
): Promise<VernacularSuggestHit[]> {
  if (hits.length === 0) return hits;
  const bySpecies = new Map<string, string>();
  const ids = [
    ...new Set(
      hits
        .filter((hit) => hit.kind !== "genus")
        .map((hit) => hit.species_id),
    ),
  ];
  for (let i = 0; i < ids.length; i += ID_IN_CHUNK) {
    const chunk = ids.slice(i, i + ID_IN_CHUNK);
    const { data, error } = await sb
      .from("species_media")
      .select("species_id, url, media_type, is_cover, is_primary, needs_review, sort_order")
      .in("species_id", chunk)
      .in("media_type", [...PHOTO_MEDIA_TYPES]);
    if (error) throw new Error(error.message);
    const grouped = new Map<string, typeof data>();
    for (const row of data ?? []) {
      const list = grouped.get(row.species_id as string) ?? [];
      list.push(row);
      grouped.set(row.species_id as string, list);
    }
    for (const [speciesId, rows] of grouped) {
      const best = [...(rows ?? [])].sort((a, b) => {
        const review =
          Number(a.needs_review === true) - Number(b.needs_review === true);
        if (review !== 0) return review;
        const cover =
          Number(!(a.is_cover || a.is_primary)) -
          Number(!(b.is_cover || b.is_primary));
        if (cover !== 0) return cover;
        return Number(a.sort_order ?? 0) - Number(b.sort_order ?? 0);
      })[0];
      if (best?.url) bySpecies.set(speciesId, String(best.url));
    }
  }
  const familyBySpecies = new Map<string, string>();
  for (let i = 0; i < ids.length; i += ID_IN_CHUNK) {
    const chunk = ids.slice(i, i + ID_IN_CHUNK);
    const { data, error } = await sb
      .from("species")
      .select("id, genera!inner(families!inner(scientific_name))")
      .in("id", chunk)
      .eq("is_accepted", true);
    if (error) throw new Error(error.message);
    for (const row of data ?? []) {
      const family = nestedFamily(row.genera);
      if (family) familyBySpecies.set(row.id as string, family);
    }
  }
  return hits.map((hit) => ({
    ...hit,
    photoUrl:
      hit.kind === "genus"
        ? hit.photoUrl
        : fruitMediaDisplayUrl(bySpecies.get(hit.species_id) ?? hit.photoUrl, "thumb"),
    family:
      hit.kind === "genus"
        ? hit.family ?? null
        : familyBySpecies.get(hit.species_id) ?? hit.family ?? null,
  }));
}

async function loadSpeciesMeta(
  sb: SupabaseClient,
  ids: string[],
): Promise<Map<string, SpeciesMeta>> {
  const meta = new Map<string, SpeciesMeta>();
  const unique = [...new Set(ids.filter(Boolean))];
  for (let i = 0; i < unique.length; i += ID_IN_CHUNK) {
    const chunk = unique.slice(i, i + ID_IN_CHUNK);
    const { data, error } = await sb
      .from("species")
      .select(SPECIES_META_SELECT)
      .in("id", chunk)
      .eq("is_accepted", true);
    if (error) throw new Error(error.message);
    for (const row of data ?? []) {
      meta.set(row.id as string, {
        scientific_name: String(row.scientific_name ?? ""),
        genus: nestedGenus(row.genera),
        family: nestedFamily(row.genera),
      });
    }
  }
  return meta;
}

async function suggestRanked(
  sb: SupabaseClient,
  query: string,
  limit: number,
  locale: string,
  languageCodes: string[] | null,
): Promise<VernacularSuggestHit[]> {
  const needle = foldName(query);
  if (needle.length < 2) return [];
  const likeQuery = escapeLike(query);
  const prefix = `${likeQuery}%`;
  const contains = `%${likeQuery}%`;
  const currentCodes = new Set(
    languageCodesForLocale(locale).map((code) => code.toLowerCase()),
  );
  const currentLocale = normalizeLanguageCode(locale);

  const vernacularPrefix = sb
    .from("vernacular_names")
    .select("species_id, name, language_code, is_preferred")
    .ilike("name", prefix)
    .limit(120);
  const vernacularPrefixQuery =
    languageCodes && languageCodes.length > 0
      ? vernacularPrefix.in("language_code", languageCodes)
      : vernacularPrefix;

  const [generaRes, speciesPrefixRes, speciesExactRes, synonymRes, vernacularPrefixRes] =
    await Promise.all([
      sb.from("genera").select("id, scientific_name").ilike("scientific_name", prefix).limit(20),
      sb
        .from("species")
        .select("id, scientific_name, genus_id, genera!inner(scientific_name)")
        .eq("is_accepted", true)
        .ilike("scientific_name", prefix)
        .limit(40),
      sb
        .from("species")
        .select("id, scientific_name, genera!inner(scientific_name)")
        .eq("is_accepted", true)
        .ilike("scientific_name", likeQuery)
        .limit(8),
      sb
        .from("taxonomic_synonyms")
        .select("species_id, synonym_name")
        .ilike("synonym_name", prefix)
        .limit(40),
      vernacularPrefixQuery,
    ]);

  if (generaRes.error) throw new Error(generaRes.error.message);
  if (speciesPrefixRes.error) throw new Error(speciesPrefixRes.error.message);
  if (speciesExactRes.error) throw new Error(speciesExactRes.error.message);
  if (synonymRes.error) throw new Error(synonymRes.error.message);
  if (vernacularPrefixRes.error) throw new Error(vernacularPrefixRes.error.message);

  const ranked = new Map<string, RankedHit>();
  const genusHits: RankedHit[] = [];

  for (const row of generaRes.data ?? []) {
    const genus = String(row.scientific_name ?? "").trim();
    if (!genus) continue;
    const folded = foldName(genus);
    if (folded !== needle && !folded.startsWith(needle)) continue;
    genusHits.push({
      species_id: genusOutlookId(genus),
      scientific_name: genus,
      genus,
      matched_vernacular_name: genus,
      language_code: "",
      is_preferred: false,
      photoUrl: null,
      kind: "genus",
      rank: folded === needle ? 0 : 1,
      trgm: folded === needle ? 1 : trigramishScore(genus, query),
    });
  }

  const genusIds = (generaRes.data ?? [])
    .map((row) => row.id as string)
    .filter(Boolean);
  if (genusIds.length > 0) {
    const { data: genusSpecies, error } = await sb
      .from("species")
      .select("id, scientific_name, genera!inner(scientific_name)")
      .eq("is_accepted", true)
      .in("genus_id", genusIds)
      .order("scientific_name")
      .limit(40);
    if (error) throw new Error(error.message);
    for (const row of genusSpecies ?? []) {
      const scientific = String(row.scientific_name ?? "");
      const genus = nestedGenus(row.genera);
      keepBest(ranked, {
        species_id: row.id as string,
        scientific_name: scientific,
        genus,
        matched_vernacular_name: scientific,
        language_code: "",
        is_preferred: false,
        photoUrl: null,
        kind: "species",
        rank: foldName(scientific) === needle ? 0 : 1,
        trgm: trigramishScore(scientific, query),
      });
    }
  }

  for (const row of [...(speciesExactRes.data ?? []), ...(speciesPrefixRes.data ?? [])]) {
    const scientific = String(row.scientific_name ?? "");
    const genus = nestedGenus(row.genera);
    const sciFold = foldName(scientific);
    const genusFold = foldName(genus);
    const exact = sciFold === needle || genusFold === needle;
    const prefixHit = sciFold.startsWith(needle) || genusFold.startsWith(needle);
    if (!exact && !prefixHit) continue;
    keepBest(ranked, {
      species_id: row.id as string,
      scientific_name: scientific,
      genus,
      matched_vernacular_name: scientific,
      language_code: "",
      is_preferred: false,
      photoUrl: null,
      kind: "species",
      rank: exact ? 0 : 1,
      trgm: exact ? 1 : trigramishScore(scientific, query),
    });
  }

  const extraIds = [
    ...(synonymRes.data ?? []).map((row) => row.species_id as string),
    ...(vernacularPrefixRes.data ?? []).map((row) => row.species_id as string),
  ];
  const extraMeta = await loadSpeciesMeta(sb, extraIds);

  for (const row of synonymRes.data ?? []) {
    const species = extraMeta.get(row.species_id as string);
    const synonym = String(row.synonym_name ?? "");
    if (!species || !synonym) continue;
    const folded = foldName(synonym);
    if (folded !== needle && !folded.startsWith(needle)) continue;
    keepBest(ranked, {
      species_id: row.species_id as string,
      scientific_name: species.scientific_name,
      genus: species.genus,
      matched_vernacular_name: synonym,
      language_code: "",
      is_preferred: false,
      photoUrl: null,
      kind: "species",
      rank: 1,
      trgm: folded === needle ? 1 : trigramishScore(synonym, query),
    });
  }

  for (const row of vernacularPrefixRes.data ?? []) {
    const species = extraMeta.get(row.species_id as string) ?? ranked.get(row.species_id as string);
    const name = String(row.name ?? "").trim();
    if (!species || !name) continue;
    const folded = foldName(name);
    if (folded !== needle && !folded.startsWith(needle)) continue;
    const languageCode = String(row.language_code ?? "");
    const inCurrent =
      !languageCode ||
      currentCodes.has(languageCode.toLowerCase()) ||
      normalizeLanguageCode(languageCode, currentLocale) === currentLocale;
    const meta =
      "scientific_name" in species
        ? {
            scientific_name: species.scientific_name,
            genus: species.genus,
          }
        : extraMeta.get(row.species_id as string);
    if (!meta) continue;
    keepBest(ranked, {
      species_id: row.species_id as string,
      scientific_name: meta.scientific_name,
      genus: meta.genus,
      matched_vernacular_name: name,
      language_code: languageCode,
      is_preferred: Boolean(row.is_preferred),
      photoUrl: null,
      kind: "species",
      rank: inCurrent ? 2 : 3,
      trgm: folded === needle ? 1 : trigramishScore(name, query),
    });
  }

  if (ranked.size + genusHits.length < limit) {
    const fuzzyVernacular = sb
      .from("vernacular_names")
      .select("species_id, name, language_code, is_preferred")
      .ilike("name", contains)
      .limit(80);
    const fuzzyVernacularQuery =
      languageCodes && languageCodes.length > 0
        ? fuzzyVernacular.in("language_code", languageCodes)
        : fuzzyVernacular;
    const [fuzzyVernRes, fuzzySpeciesRes] = await Promise.all([
      fuzzyVernacularQuery,
      sb
        .from("species")
        .select("id, scientific_name, genera!inner(scientific_name)")
        .eq("is_accepted", true)
        .ilike("scientific_name", contains)
        .limit(40),
    ]);
    if (fuzzyVernRes.error) throw new Error(fuzzyVernRes.error.message);
    if (fuzzySpeciesRes.error) throw new Error(fuzzySpeciesRes.error.message);

    const fuzzyMeta = await loadSpeciesMeta(
      sb,
      (fuzzyVernRes.data ?? []).map((row) => row.species_id as string),
    );
    for (const row of fuzzySpeciesRes.data ?? []) {
      const scientific = String(row.scientific_name ?? "");
      const score = Math.max(
        trigramishScore(scientific, query),
        trigramishScore(nestedGenus(row.genera), query),
      );
      if (score < FUZZY_NAME_THRESHOLD) continue;
      keepBest(ranked, {
        species_id: row.id as string,
        scientific_name: scientific,
        genus: nestedGenus(row.genera),
        matched_vernacular_name: scientific,
        language_code: "",
        is_preferred: false,
        photoUrl: null,
        kind: "species",
        rank: 4,
        trgm: score,
      });
    }
    for (const row of fuzzyVernRes.data ?? []) {
      const name = String(row.name ?? "").trim();
      const meta = fuzzyMeta.get(row.species_id as string);
      if (!name || !meta) continue;
      const score = trigramishScore(name, query);
      if (score < FUZZY_NAME_THRESHOLD) continue;
      keepBest(ranked, {
        species_id: row.species_id as string,
        scientific_name: meta.scientific_name,
        genus: meta.genus,
        matched_vernacular_name: name,
        language_code: String(row.language_code ?? ""),
        is_preferred: Boolean(row.is_preferred),
        photoUrl: null,
        kind: "species",
        rank: 4,
        trgm: score,
      });
    }
  }

  const rankedHits = [...genusHits, ...ranked.values()].sort((a, b) => {
    if (a.rank !== b.rank) return a.rank - b.rank;
    if (a.kind !== b.kind) return a.kind === "genus" ? -1 : 1;
    if (a.trgm !== b.trgm) return b.trgm - a.trgm;
    return a.scientific_name.localeCompare(b.scientific_name, "en");
  });

  const pool = rankedHits.slice(0, Math.max(limit * 3, 24));
  const withPhotos = await attachPhotos(
    sb,
    pool.map(({ rank: _rank, trgm: _trgm, ...hit }) => hit),
  );

  return withPhotos
    .map((hit, index) => ({
      ...hit,
      rank: pool[index]?.rank ?? 9,
      trgm: pool[index]?.trgm ?? 0,
    }))
    .sort((a, b) => {
      if (a.rank !== b.rank) return a.rank - b.rank;
      if (a.kind !== b.kind) return a.kind === "genus" ? -1 : 1;
      const aPhoto = Boolean(a.photoUrl);
      const bPhoto = Boolean(b.photoUrl);
      if (aPhoto !== bPhoto) return aPhoto ? -1 : 1;
      if (a.trgm !== b.trgm) return b.trgm - a.trgm;
      return a.scientific_name.localeCompare(b.scientific_name, "en");
    })
    .slice(0, limit)
    .map(({ rank: _rank, trgm: _trgm, ...hit }) => hit);
}

export async function suggestVernacularNames(
  params: {
    query: string;
    limit?: number;
    locale?: string;
    languageCodes?: string[] | null;
  },
  client?: SupabaseClient | null,
): Promise<VernacularSuggestResult> {
  const query = params.query.trim();
  const limit = Math.min(100, Math.max(1, params.limit ?? DEFAULT_LIMIT));
  if (query.length < 2) return emptyResult(query, limit);

  let sb: SupabaseClient | null = null;
  try {
    sb = client ?? getSupabaseServerClient();
  } catch {
    return emptyResult(query, limit);
  }
  if (!sb) return emptyResult(query, limit);

  const locale = params.locale ?? "de";
  const languageCodes =
    params.languageCodes === null
      ? null
      : params.languageCodes ??
        (params.locale ? languageCodesForLocale(params.locale) : null);

  try {
    const fetchLimit = Math.max(limit, 10);
    const hits = await dropExcludedSuggestHits(
      sb,
      await suggestRanked(sb, query, fetchLimit, locale, languageCodes),
    );
    return {
      query,
      items: hits.slice(0, fetchLimit),
      total: hits.length,
      limit: fetchLimit,
      source: "supabase",
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new Error(`Vernacular-Autocomplete fehlgeschlagen: ${message}`);
  }
}

async function fetchAllSuggestRows<T>(
  run: (
    from: number,
    to: number,
  ) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
): Promise<T[]> {
  const size = 1000;
  const out: T[] = [];
  for (let from = 0; ; from += size) {
    const { data, error } = await run(from, from + size - 1);
    if (error) throw new Error(error.message);
    const rows = data ?? [];
    out.push(...rows);
    if (rows.length < size) break;
  }
  return out;
}

type RankedId = { id: string; scientific: string; rank: number };

function keepRankedId(map: Map<string, RankedId>, next: RankedId) {
  const previous = map.get(next.id);
  if (!previous || next.rank < previous.rank) map.set(next.id, next);
}

/** Direkte Prefix-/Exact-Suche ohne den kompletten Namensindex zu laden. */
export async function rankedCatalogSpeciesIds(
  sb: SupabaseClient,
  query: string,
  locale = "de",
): Promise<string[]> {
  const needle = foldName(query);
  if (needle.length < 2) return [];
  const likeQuery = escapeLike(query);
  const prefix = `${likeQuery}%`;
  const contains = `%${likeQuery}%`;
  const currentLocale = normalizeLanguageCode(locale);
  const currentCodes = new Set(
    languageCodesForLocale(locale).map((code) => code.toLowerCase()),
  );

  const genera = await fetchAllSuggestRows<{ id: string; scientific_name: string }>(
    (from, to) =>
      sb
        .from("genera")
        .select("id, scientific_name")
        .ilike("scientific_name", prefix)
        .range(from, to),
  );
  const exactGenus = genera.find((row) => foldName(row.scientific_name) === needle);
  if (exactGenus) {
    const species = await fetchAllSuggestRows<{ id: string; scientific_name: string }>(
      (from, to) =>
        sb
          .from("species")
          .select("id, scientific_name")
          .eq("is_accepted", true)
          .eq("genus_id", exactGenus.id)
          .order("scientific_name")
          .range(from, to),
    );
    return species.map((row) => row.id);
  }

  const ranked = new Map<string, RankedId>();
  const [speciesRows, synonymRows, vernacularRows] = await Promise.all([
    fetchAllSuggestRows<{
      id: string;
      scientific_name: string;
      genera?: { scientific_name?: string } | { scientific_name?: string }[] | null;
    }>((from, to) =>
      sb
        .from("species")
        .select("id, scientific_name, genera!inner(scientific_name)")
        .eq("is_accepted", true)
        .ilike("scientific_name", prefix)
        .range(from, to),
    ),
    fetchAllSuggestRows<{ species_id: string; synonym_name: string }>((from, to) =>
      sb
        .from("taxonomic_synonyms")
        .select("species_id, synonym_name")
        .ilike("synonym_name", prefix)
        .range(from, to),
    ),
    fetchAllSuggestRows<{
      species_id: string;
      name: string;
      language_code?: string | null;
    }>((from, to) =>
      sb
        .from("vernacular_names")
        .select("species_id, name, language_code")
        .ilike("name", prefix)
        .range(from, to),
    ),
  ]);

  for (const row of speciesRows) {
    const scientific = String(row.scientific_name ?? "");
    const genus = nestedGenus(row.genera);
    const sciFold = foldName(scientific);
    const genusFold = foldName(genus);
    if (sciFold === needle || genusFold === needle) {
      keepRankedId(ranked, { id: row.id, scientific, rank: 0 });
    } else if (sciFold.startsWith(needle) || genusFold.startsWith(needle)) {
      keepRankedId(ranked, { id: row.id, scientific, rank: 1 });
    }
  }

  for (const row of genera) {
    if (foldName(row.scientific_name) === needle) continue;
    if (!foldName(row.scientific_name).startsWith(needle)) continue;
    const genusSpecies = await fetchAllSuggestRows<{ id: string; scientific_name: string }>(
      (from, to) =>
        sb
          .from("species")
          .select("id, scientific_name")
          .eq("is_accepted", true)
          .eq("genus_id", row.id)
          .range(from, to),
    );
    for (const species of genusSpecies) {
      keepRankedId(ranked, {
        id: species.id,
        scientific: species.scientific_name,
        rank: 1,
      });
    }
  }

  const extraIds = [
    ...synonymRows.map((row) => row.species_id),
    ...vernacularRows.map((row) => row.species_id),
  ];
  const extraMeta = await loadSpeciesMeta(sb, extraIds);
  for (const row of synonymRows) {
    const meta = extraMeta.get(row.species_id);
    const folded = foldName(row.synonym_name ?? "");
    if (!meta || (folded !== needle && !folded.startsWith(needle))) continue;
    keepRankedId(ranked, {
      id: row.species_id,
      scientific: meta.scientific_name,
      rank: 1,
    });
  }
  for (const row of vernacularRows) {
    const meta = extraMeta.get(row.species_id);
    const folded = foldName(row.name ?? "");
    if (!meta || (folded !== needle && !folded.startsWith(needle))) continue;
    const languageCode = String(row.language_code ?? "");
    const inCurrent =
      !languageCode ||
      currentCodes.has(languageCode.toLowerCase()) ||
      normalizeLanguageCode(languageCode, currentLocale) === currentLocale;
    keepRankedId(ranked, {
      id: row.species_id,
      scientific: meta.scientific_name,
      rank: inCurrent ? 2 : 3,
    });
  }

  if (ranked.size < 8) {
    const [fuzzySpecies, fuzzyVernacular] = await Promise.all([
      fetchAllSuggestRows<{
        id: string;
        scientific_name: string;
        genera?: { scientific_name?: string } | { scientific_name?: string }[] | null;
      }>((from, to) =>
        sb
          .from("species")
          .select("id, scientific_name, genera!inner(scientific_name)")
          .eq("is_accepted", true)
          .ilike("scientific_name", contains)
          .range(from, to),
      ),
      fetchAllSuggestRows<{ species_id: string; name: string }>((from, to) =>
        sb
          .from("vernacular_names")
          .select("species_id, name")
          .ilike("name", contains)
          .range(from, to),
      ),
    ]);
    for (const row of fuzzySpecies) {
      const score = Math.max(
        trigramishScore(row.scientific_name, query),
        trigramishScore(nestedGenus(row.genera), query),
      );
      if (score < FUZZY_NAME_THRESHOLD) continue;
      keepRankedId(ranked, {
        id: row.id,
        scientific: row.scientific_name,
        rank: 4,
      });
    }
    const fuzzyMeta = await loadSpeciesMeta(
      sb,
      fuzzyVernacular.map((row) => row.species_id),
    );
    for (const row of fuzzyVernacular) {
      const meta = fuzzyMeta.get(row.species_id);
      if (!meta || trigramishScore(row.name, query) < FUZZY_NAME_THRESHOLD) continue;
      keepRankedId(ranked, {
        id: row.species_id,
        scientific: meta.scientific_name,
        rank: 4,
      });
    }
  }

  const ids = [...ranked.values()]
    .sort(
      (a, b) => a.rank - b.rank || a.scientific.localeCompare(b.scientific, "en"),
    )
    .map((row) => row.id);
  if (ids.length === 0) return ids;
  const excluded = new Set<string>();
  for (let i = 0; i < ids.length; i += ID_IN_CHUNK) {
    const chunk = ids.slice(i, i + ID_IN_CHUNK);
    const { data, error } = await sb
      .from("species_profiles")
      .select("species_id")
      .in("species_id", chunk)
      .eq("excluded", true);
    if (error) return ids;
    for (const row of data ?? []) excluded.add(row.species_id as string);
  }
  return excluded.size === 0 ? ids : ids.filter((id) => !excluded.has(id));
}
