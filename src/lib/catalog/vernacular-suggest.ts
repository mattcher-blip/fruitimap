import type { SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import {
  foldName,
  languageCodesForLocale,
  scoreNameMatch,
} from "@/lib/vernacular-search";
import { fruitMediaDisplayUrl, PHOTO_MEDIA_TYPES } from "@/lib/fruit-media";
import type { VernacularSuggestHit, VernacularSuggestResult } from "./types";

const DEFAULT_LIMIT = 25;
const ID_IN_CHUNK = 50;

type RpcRow = {
  species_id: string;
  scientific_name: string;
  genus: string;
  matched_vernacular_name: string;
  language_code: string;
  is_preferred: boolean | null;
  photo_url: string | null;
  exact_match?: boolean | null;
  trgm_score?: number | null;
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

function normalizeHit(row: RpcRow): VernacularSuggestHit {
  return {
    species_id: row.species_id,
    scientific_name: row.scientific_name,
    genus: row.genus,
    matched_vernacular_name: row.matched_vernacular_name,
    language_code: row.language_code,
    is_preferred: Boolean(row.is_preferred),
    photoUrl: fruitMediaDisplayUrl(row.photo_url, "thumb"),
  };
}

function trigramishScore(a: string, b: string): number {
  const left = foldName(a);
  const right = foldName(b);
  if (!left || !right) return 0;
  if (left === right) return 1;
  const grams = (value: string) => {
    const padded = `  ${value} `;
    const out = new Set<string>();
    for (let i = 0; i < padded.length - 2; i += 1) {
      out.add(padded.slice(i, i + 3));
    }
    return out;
  };
  const aGrams = grams(left);
  const bGrams = grams(right);
  let overlap = 0;
  for (const gram of aGrams) {
    if (bGrams.has(gram)) overlap += 1;
  }
  return overlap / Math.max(aGrams.size, bGrams.size, 1);
}

async function attachPhotos(
  sb: SupabaseClient,
  hits: VernacularSuggestHit[],
): Promise<VernacularSuggestHit[]> {
  if (hits.length === 0) return hits;
  const bySpecies = new Map<string, string>();
  const ids = [...new Set(hits.map((hit) => hit.species_id))];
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
  return hits.map((hit) => ({
    ...hit,
    photoUrl: fruitMediaDisplayUrl(bySpecies.get(hit.species_id) ?? hit.photoUrl, "thumb"),
  }));
}

async function suggestViaRpc(
  sb: SupabaseClient,
  query: string,
  limit: number,
  languageCodes: string[] | null,
): Promise<VernacularSuggestHit[] | null> {
  const { data, error } = await sb.rpc("search_vernacular_autocomplete", {
    search_query: query,
    result_limit: limit,
    language_codes: languageCodes,
  });
  if (error) {
    if (/Could not find the function|schema cache|does not exist/i.test(error.message)) {
      return null;
    }
    throw new Error(error.message);
  }
  return ((data ?? []) as RpcRow[]).map(normalizeHit);
}

async function suggestViaFallback(
  sb: SupabaseClient,
  query: string,
  limit: number,
  languageCodes: string[] | null,
): Promise<VernacularSuggestHit[]> {
  const needle = foldName(query);
  if (needle.length < 2) return [];

  let nameQuery = sb
    .from("vernacular_names")
    .select("species_id, name, language_code, is_preferred")
    .ilike("name", `%${query}%`)
    .limit(Math.min(400, Math.max(limit * 12, 80)));
  if (languageCodes && languageCodes.length > 0) {
    nameQuery = nameQuery.in("language_code", languageCodes);
  }
  const { data: vernacularRows, error: vernacularError } = await nameQuery;
  if (vernacularError) throw new Error(vernacularError.message);

  const candidates = (vernacularRows ?? [])
    .map((row) => {
      const name = String(row.name ?? "").trim();
      if (!name) return null;
      const matchScore = scoreNameMatch(foldName(name), needle, false);
      const exact = foldName(name) === needle;
      const preferred = Boolean(row.is_preferred);
      const trgm = trigramishScore(name, query);
      if (matchScore === null && trgm < 0.18 && !exact) return null;
      return {
        species_id: row.species_id as string,
        matched_vernacular_name: name,
        language_code: String(row.language_code ?? ""),
        is_preferred: preferred,
        exact,
        matchTier: exact ? 0 : matchScore === 0 ? 0 : matchScore === 1 ? 2 : matchScore === 2 ? 1 : 3,
        trgm,
      };
    })
    .filter((row): row is NonNullable<typeof row> => Boolean(row));

  if (candidates.length === 0) return [];

  const bestBySpecies = new Map<string, (typeof candidates)[number]>();
  for (const row of candidates) {
    const previous = bestBySpecies.get(row.species_id);
    if (!previous) {
      bestBySpecies.set(row.species_id, row);
      continue;
    }
    const better =
      row.matchTier !== previous.matchTier
        ? row.matchTier < previous.matchTier
        : row.is_preferred !== previous.is_preferred
          ? row.is_preferred
          : row.trgm !== previous.trgm
            ? row.trgm > previous.trgm
            : row.matched_vernacular_name.localeCompare(previous.matched_vernacular_name) < 0;
    if (better) bestBySpecies.set(row.species_id, row);
  }

  const speciesIds = [...bestBySpecies.keys()];
  const meta = new Map<string, { scientific_name: string; genus: string }>();
  for (let i = 0; i < speciesIds.length; i += ID_IN_CHUNK) {
    const chunk = speciesIds.slice(i, i + ID_IN_CHUNK);
    const { data, error } = await sb
      .from("species")
      .select("id, scientific_name, genera!inner(scientific_name)")
      .in("id", chunk)
      .eq("is_accepted", true);
    if (error) throw new Error(error.message);
    for (const row of data ?? []) {
      const genus = Array.isArray(row.genera) ? row.genera[0] : row.genera;
      meta.set(row.id as string, {
        scientific_name: row.scientific_name as string,
        genus: (genus as { scientific_name?: string } | null)?.scientific_name ?? "",
      });
    }
  }

  const ranked = [...bestBySpecies.values()]
    .map((row) => {
      const species = meta.get(row.species_id);
      if (!species) return null;
      return {
        species_id: row.species_id,
        scientific_name: species.scientific_name,
        genus: species.genus,
        matched_vernacular_name: row.matched_vernacular_name,
        language_code: row.language_code,
        is_preferred: row.is_preferred,
        photoUrl: null as string | null,
        exact: row.exact,
        matchTier: row.matchTier,
        trgm: row.trgm,
      };
    })
    .filter((row): row is NonNullable<typeof row> => Boolean(row))
    .sort((a, b) => {
      if (a.exact !== b.exact) return a.exact ? -1 : 1;
      if (a.matchTier !== b.matchTier) return a.matchTier - b.matchTier;
      if (a.is_preferred !== b.is_preferred) return a.is_preferred ? -1 : 1;
      if (a.trgm !== b.trgm) return b.trgm - a.trgm;
      return a.scientific_name.localeCompare(b.scientific_name, "en");
    })
    .slice(0, limit);

  return attachPhotos(
    sb,
    ranked.map(({ exact: _exact, matchTier: _tier, trgm: _trgm, ...hit }) => hit),
  );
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

  const languageCodes =
    params.languageCodes === null
      ? null
      : params.languageCodes ??
        (params.locale ? languageCodesForLocale(params.locale) : null);

  try {
    const rpcHits = await suggestViaRpc(sb, query, limit, languageCodes);
    if (rpcHits) {
      return {
        query,
        items: rpcHits,
        total: rpcHits.length,
        limit,
        source: "supabase",
      };
    }
    const fallbackHits = await suggestViaFallback(sb, query, limit, languageCodes);
    return {
      query,
      items: fallbackHits,
      total: fallbackHits.length,
      limit,
      source: "supabase",
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    throw new Error(`Vernacular-Autocomplete fehlgeschlagen: ${message}`);
  }
}
