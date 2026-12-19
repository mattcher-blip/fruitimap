import type { SupabaseClient } from "@supabase/supabase-js";
import {
  TIER1_SCIENTIFIC_NAMES,
  hasSparseTraitFilter,
  missingTraits,
  resolveDataTier,
  resolveReviewStatus,
  traitModeOf,
  type MatchKind,
} from "@/lib/data-tiers";
import { intersectSpeciesIds, type SearchState } from "@/lib/filters";
import { colorFilterTokens, colorsMatchFilter } from "@/lib/fruit-colors";
import {
  getSteckbriefById,
  listSteckbriefe,
  type GrowthForm,
  type RarityLevel,
  type SpeciesSteckbrief,
} from "@/lib/species";
import { isPhotoMediaType, PHOTO_MEDIA_TYPES } from "@/lib/fruit-media";
import { applySamplePageOverlay } from "@/lib/sample-pages";
import { getSupabaseEnvDiagnostics } from "@/lib/supabase/env";
import {
  getSupabaseServerClient,
  getServerEnvResolution,
} from "@/lib/supabase/server";
import { FRUIT_USED_PARTS, type FoodScope } from "./scope";
import type {
  CatalogSearchParams,
  CatalogSearchResult,
  CatalogSpot,
  BookLeafMeta,
  BookPageRef,
  CatalogSpotResult,
  ScopeCounts,
  SpeciesListItem,
  SteckbriefResult,
  TraitCoverage,
  BookStreamResult,
} from "./types";

const DEFAULT_PAGE_SIZE = 24;

/** Grobe Zentroide für Kontinent-/Länder-Darstellung auf der Demo-Karte. */
const REGION_COORDS: Record<string, { lat: number; lng: number }> = {
  europe: { lat: 50.0, lng: 10.0 },
  africa: { lat: 5.0, lng: 20.0 },
  asia: { lat: 35.0, lng: 100.0 },
  "asia-temperate": { lat: 40.0, lng: 100.0 },
  "asia-tropical": { lat: 10.0, lng: 100.0 },
  australasia: { lat: -25.0, lng: 135.0 },
  pacific: { lat: -10.0, lng: 160.0 },
  "northern america": { lat: 40.0, lng: -100.0 },
  "n_america": { lat: 40.0, lng: -100.0 },
  "southern america": { lat: -15.0, lng: -60.0 },
  "s_america": { lat: -15.0, lng: -60.0 },
  deutschland: { lat: 51.0, lng: 10.0 },
  germany: { lat: 51.0, lng: 10.0 },
  frankreich: { lat: 46.5, lng: 2.5 },
  france: { lat: 46.5, lng: 2.5 },
  italien: { lat: 42.5, lng: 12.5 },
  italy: { lat: 42.5, lng: 12.5 },
  österreich: { lat: 47.5, lng: 14.5 },
  austria: { lat: 47.5, lng: 14.5 },
  schweiz: { lat: 46.8, lng: 8.2 },
  switzerland: { lat: 46.8, lng: 8.2 },
};

type ProfileJoinRow = {
  species_id: string;
  where_to_find: string | null;
  distribution: string | null;
  usda_hardiness_zones: number[] | null;
  growth_forms: GrowthForm[] | null;
  colors: string[] | null;
  tastes: string[] | null;
  uses: string[] | null;
  used_parts: string[] | null;
  rarity: RarityLevel | null;
  unique_feature: string | null;
  fruit_size_cm_min: number | null;
  fruit_size_cm_max: number | null;
  shelf_life_days_min: number | null;
  shelf_life_days_max: number | null;
  seed_count_min: number | null;
  seed_count_max: number | null;
  size_label: string | null;
  storage_notes: string | null;
  seed_count_notes: string | null;
  plant_height_m_min: number | null;
  plant_height_m_max: number | null;
  related_species_ids: string[] | null;
  data_tier?: number | null;
  review_status?: string | null;
  species: {
    id: string;
    scientific_name: string;
    authorship: string | null;
    description: string | null;
    rank: string;
    is_accepted: boolean;
    genus_id: string;
    genera: {
      id: string;
      scientific_name: string;
      family_id: string;
      name_de: string | null;
      families: {
        id: string;
        scientific_name: string;
        name_de: string | null;
        name_en: string | null;
      };
    };
  };
};

const PROFILE_SELECT = `
  species_id,
  where_to_find,
  distribution,
  usda_hardiness_zones,
  growth_forms,
  colors,
  tastes,
  uses,
  used_parts,
  rarity,
  unique_feature,
  fruit_size_cm_min,
  fruit_size_cm_max,
  shelf_life_days_min,
  shelf_life_days_max,
  seed_count_min,
  seed_count_max,
  size_label,
  storage_notes,
  seed_count_notes,
  plant_height_m_min,
  plant_height_m_max,
  related_species_ids,
  data_tier,
  review_status,
  species!inner (
    id,
    scientific_name,
    authorship,
    description,
    rank,
    is_accepted,
    genus_id,
    genera!inner (
      id,
      scientific_name,
      family_id,
      name_de,
      families!inner (
        id,
        scientific_name,
        name_de,
        name_en
      )
    )
  )
`;

const PROFILE_SELECT_BASE = PROFILE_SELECT.replace(
  "  data_tier,\n  review_status,\n",
  "",
);

const PROFILE_SELECT_WITH_PHOTO = PROFILE_SELECT.replace(
  "species!inner (",
  `species!inner (
    species_media!inner (
      id,
      media_type
    ),`,
);

let tierColumnsAvailable: boolean | null = null;

const ID_IN_CHUNK = 50;

function hasFruitParts(parts: string[] | null | undefined): boolean {
  if (!parts?.length) return false;
  return parts.some((p) => {
    const n = p.toLowerCase();
    return n === "fruit" || n === "fruits";
  });
}

function matchesDemoScope(item: SpeciesSteckbrief, scope: FoodScope): boolean {
  if (scope === "all") return true;
  return hasFruitParts(item.profile.used_parts);
}

function applyDemoFilters(
  items: SpeciesSteckbrief[],
  search: SearchState,
): SpeciesSteckbrief[] {
  const q = search.query.trim().toLowerCase();
  const f = search.filters;

  return items.filter((item) => {
    if (search.speciesIds) {
      if (!search.speciesIds.includes(item.species.id)) return false;
    }
    /* Demo-Steckbriefe haben keine Medien — Foto-Filter nur bei Live-Daten */
    if (q) {
      const hay = [
        item.species.scientific_name,
        item.family.scientific_name,
        item.genus.scientific_name,
        item.species.description,
        ...item.vernacular_names.map((n) => n.name),
        ...item.synonyms.map((s) => s.synonym_name),
        item.profile.unique_feature,
        item.profile.where_to_find,
        item.profile.distribution,
        ...item.profile.colors,
        ...item.profile.uses,
        ...item.profile.used_parts,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (typeof f.family === "string" && f.family) {
      if (!item.family.scientific_name.toLowerCase().includes(f.family.toLowerCase())) {
        return false;
      }
    }
    if (typeof f.genus === "string" && f.genus) {
      if (!item.genus.scientific_name.toLowerCase().includes(f.genus.toLowerCase())) {
        return false;
      }
    }
    if (Array.isArray(f.growth_form) && f.growth_form.length > 0) {
      if (!f.growth_form.some((g) => item.profile.growth_forms.includes(g as GrowthForm))) {
        return false;
      }
    }
    const resilient = traitModeOf(search.traitMode) === "resilient";
    if (Array.isArray(f.taste) && f.taste.length > 0) {
      const filled = item.profile.tastes.length > 0;
      const hit = f.taste.some((t) => item.profile.tastes.includes(t));
      if (!hit && !(resilient && !filled)) return false;
    }
    if (Array.isArray(f.usda_zones) && f.usda_zones.length > 0) {
      const zones = f.usda_zones.map(Number);
      const filled = item.profile.usda_hardiness_zones.length > 0;
      const hit = zones.some((z) => item.profile.usda_hardiness_zones.includes(z));
      if (!hit && !(resilient && !filled)) return false;
    }
    if (typeof f.rarity === "string" && f.rarity) {
      if (item.profile.rarity !== f.rarity) return false;
    }
    if (typeof f.color === "string" && f.color) {
      const filled = item.profile.colors.length > 0;
      const hit = colorsMatchFilter(item.profile.colors, f.color);
      if (!hit && !(resilient && !filled)) return false;
    }
    if (f.shelf_life && typeof f.shelf_life === "object" && !Array.isArray(f.shelf_life)) {
      const min = Number(f.shelf_life.min);
      const max = Number(f.shelf_life.max);
      const filled =
        item.profile.shelf_life_days_min != null || item.profile.shelf_life_days_max != null;
      if (!filled) {
        if (!resilient) return false;
      } else {
        if (
          Number.isFinite(min) &&
          item.profile.shelf_life_days_max != null &&
          item.profile.shelf_life_days_max < min
        ) {
          return false;
        }
        if (
          Number.isFinite(max) &&
          item.profile.shelf_life_days_min != null &&
          item.profile.shelf_life_days_min > max
        ) {
          return false;
        }
      }
    }
    if (typeof f.use === "string" && f.use) {
      if (!item.profile.uses.some((u) => u.toLowerCase().includes(f.use!.toString().toLowerCase()))) {
        return false;
      }
    }
    if (typeof f.used_parts === "string" && f.used_parts) {
      if (
        !item.profile.used_parts.some((u) =>
          u.toLowerCase().includes(f.used_parts!.toString().toLowerCase()),
        )
      ) {
        return false;
      }
    }
    if (typeof f.where_to_find === "string" && f.where_to_find) {
      if (
        !(item.profile.where_to_find ?? "")
          .toLowerCase()
          .includes(f.where_to_find.toLowerCase())
      ) {
        return false;
      }
    }
    if (typeof f.distribution === "string" && f.distribution) {
      if (
        !(item.profile.distribution ?? "")
          .toLowerCase()
          .includes(f.distribution.toLowerCase())
      ) {
        return false;
      }
    }
    if (typeof f.countries === "string" && f.countries) {
      const needle = f.countries.toLowerCase();
      const hit = item.regions.some((r) => {
        const name = (r.region?.name ?? "").toLowerCase();
        const nameDe = (r.region?.name_de ?? "").toLowerCase();
        return name.includes(needle) || nameDe.includes(needle);
      });
      if (!hit) return false;
    }
    if (typeof f.continent === "string" && f.continent) {
      const needle = f.continent.toLowerCase().replace(/_/g, " ");
      const hit = item.regions.some((r) => {
        if (r.region?.region_type !== "continent") return false;
        return (r.region.name ?? "").toLowerCase().includes(needle);
      });
      if (!hit) return false;
    }
    return true;
  });
}

function matchKindFor(
  search: SearchState,
  profile: {
    colors: string[];
    tastes: string[];
    usda_hardiness_zones: number[];
    shelf_life_days_min: number | null;
    shelf_life_days_max: number | null;
  },
  hasPhoto: boolean,
): MatchKind | undefined {
  if (!hasSparseTraitFilter(search)) return undefined;
  const f = search.filters;
  if (typeof f.color === "string" && f.color && profile.colors.length === 0) {
    return "unreviewed";
  }
  if (Array.isArray(f.taste) && f.taste.length > 0 && profile.tastes.length === 0) {
    return "unreviewed";
  }
  if (
    Array.isArray(f.usda_zones) &&
    f.usda_zones.length > 0 &&
    profile.usda_hardiness_zones.length === 0
  ) {
    return "unreviewed";
  }
  if (
    f.shelf_life &&
    typeof f.shelf_life === "object" &&
    !Array.isArray(f.shelf_life) &&
    profile.shelf_life_days_min == null &&
    profile.shelf_life_days_max == null
  ) {
    return "unreviewed";
  }
  if (search.photoOnly && !hasPhoto) return "unreviewed";
  return "exact";
}

function toListItem(
  row: ProfileJoinRow,
  search: SearchState,
  hasPhoto = false,
): SpeciesListItem {
  const sp = row.species;
  const genus = sp.genera;
  const family = genus.families;
  const profile = {
    colors: row.colors ?? [],
    tastes: row.tastes ?? [],
    usda_hardiness_zones: row.usda_hardiness_zones ?? [],
    shelf_life_days_min: row.shelf_life_days_min,
    shelf_life_days_max: row.shelf_life_days_max,
  };
  return {
    id: sp.id,
    scientificName: sp.scientific_name,
    authorship: sp.authorship,
    description: sp.description,
    family: family.scientific_name,
    genus: genus.scientific_name,
    usedParts: row.used_parts ?? [],
    growthForms: (row.growth_forms ?? []) as GrowthForm[],
    rarity: row.rarity,
    distribution: row.distribution,
    colors: profile.colors,
    dataTier: resolveDataTier(sp.scientific_name, row.data_tier),
    reviewStatus: resolveReviewStatus(profile, row.review_status),
    hasPhoto,
    missingTraits: missingTraits(profile, hasPhoto),
    matchKind: matchKindFor(search, profile, hasPhoto),
  };
}

function demoToListItem(item: SpeciesSteckbrief, search: SearchState): SpeciesListItem {
  const hasPhoto = item.media.some((m) => isPhotoMediaType(m.media_type));
  return {
    id: item.species.id,
    scientificName: item.species.scientific_name,
    authorship: item.species.authorship,
    description: item.species.description,
    family: item.family.scientific_name,
    genus: item.genus.scientific_name,
    usedParts: item.profile.used_parts,
    growthForms: item.profile.growth_forms,
    rarity: item.profile.rarity,
    distribution: item.profile.distribution,
    colors: item.profile.colors,
    dataTier: resolveDataTier(item.species.scientific_name, item.profile.data_tier),
    reviewStatus: resolveReviewStatus(item.profile, item.profile.review_status),
    hasPhoto,
    missingTraits: missingTraits(item.profile, hasPhoto),
    matchKind: matchKindFor(search, item.profile, hasPhoto),
  };
}

function steckbriefFromDemo(id: string): SpeciesSteckbrief | null {
  return getSteckbriefById(id) ?? null;
}

function applyScopeFilter<T extends { overlaps: (col: string, val: string[]) => T }>(
  query: T,
  scope: FoodScope,
): T {
  if (scope === "fruits") {
    return query.overlaps("used_parts", [...FRUIT_USED_PARTS]);
  }
  return query;
}

async function speciesIdsForQuery(
  sb: SupabaseClient,
  query: string,
): Promise<string[]> {
  const safe = query.replace(/[%_,.()]/g, " ").trim();
  if (!safe) return [];
  const pattern = `%${safe}%`;
  const [vern, syn, sci] = await Promise.all([
    fetchAllRows<{ species_id: string }>((from, to) =>
      sb.from("vernacular_names").select("species_id").ilike("name", pattern).range(from, to),
    ),
    fetchAllRows<{ species_id: string }>((from, to) =>
      sb
        .from("taxonomic_synonyms")
        .select("species_id")
        .ilike("synonym_name", pattern)
        .range(from, to),
    ),
    fetchAllRows<{ id: string }>((from, to) =>
      sb.from("species").select("id").ilike("scientific_name", pattern).range(from, to),
    ),
  ]);
  const ids = new Set<string>();
  for (const row of vern) ids.add(row.species_id);
  for (const row of syn) ids.add(row.species_id);
  for (const row of sci) ids.add(row.id);
  return [...ids];
}

async function fetchAllRows<T>(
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

const COUNTRY_ALIASES: Record<string, string[]> = {
  deutschland: ["Germany"],
  österreich: ["Austria"],
  oesterreich: ["Austria"],
  schweiz: ["Switzerland"],
  frankreich: ["France"],
  italien: ["Italy"],
  spanien: ["Spain"],
  niederlande: ["Netherlands"],
  belgien: ["Belgium"],
  polen: ["Poland"],
  tschechien: ["Czechia", "Czech"],
  ungarn: ["Hungary"],
  griechenland: ["Greece"],
  portugal: ["Portugal"],
  dänemark: ["Denmark"],
  daenemark: ["Denmark"],
  schweden: ["Sweden"],
  norwegen: ["Norway"],
  finnland: ["Finland"],
  irland: ["Ireland"],
  "großbritannien": ["Great Britain", "United Kingdom"],
  grossbritannien: ["Great Britain", "United Kingdom"],
  england: ["Great Britain"],
  usa: ["United States", "USA"],
  "vereinigte staaten": ["United States"],
  kanada: ["Canada"],
  mexiko: ["Mexico"],
  brasilien: ["Brazil"],
  indien: ["India"],
  china: ["China"],
  japan: ["Japan"],
  australien: ["Australia"],
  neuseeland: ["New Zealand"],
  südafrika: ["South Africa"],
  suedafrika: ["South Africa"],
  türkei: ["Türkiye", "Turkey"],
  tuerkei: ["Türkiye", "Turkey"],
  russland: ["Russia"],
};

function countrySearchTerms(country: string): string[] {
  const safe = country.replace(/[%_,.()]/g, " ").trim();
  if (!safe) return [];
  const aliases = COUNTRY_ALIASES[safe.toLowerCase()] ?? [];
  return [...new Set([safe, ...aliases])];
}

async function speciesIdsForCountry(
  sb: SupabaseClient,
  country: string,
): Promise<string[]> {
  const terms = countrySearchTerms(country);
  if (terms.length === 0) return [];
  const orFilter = terms
    .flatMap((term) => [`name.ilike."%${term}%"`, `name_de.ilike."%${term}%"`])
    .join(",");
  const regions = await fetchAllRows<{ id: string }>((from, to) =>
    sb
      .from("regions")
      .select("id")
      .or(orFilter)
      .range(from, to),
  );
  const regionIds = regions.map((r) => r.id);
  if (regionIds.length === 0) return [];
  const ids = new Set<string>();
  for (let i = 0; i < regionIds.length; i += ID_IN_CHUNK) {
    const chunk = regionIds.slice(i, i + ID_IN_CHUNK);
    const links = await fetchAllRows<{ species_id: string }>((from, to) =>
      sb.from("species_regions").select("species_id").in("region_id", chunk).range(from, to),
    );
    for (const row of links) ids.add(row.species_id);
  }
  return [...ids];
}

function applyPhotoFilter(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  query: any,
  photoOnly?: boolean,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
): any {
  if (!photoOnly) return query;
  return query.in("species.species_media.media_type", [...PHOTO_MEDIA_TYPES]);
}

function profileSelect(photoJoin: boolean): string {
  const base = tierColumnsAvailable === false ? PROFILE_SELECT_BASE : PROFILE_SELECT;
  if (!photoJoin) return base;
  return base.replace(
    "species!inner (",
    `species!inner (
    species_media!inner (
      id,
      media_type
    ),`,
  );
}

function isMissingTierColumn(message: string | undefined): boolean {
  if (!message) return false;
  return /data_tier|review_status/i.test(message);
}

async function speciesIdsWithPhoto(
  sb: SupabaseClient,
  ids: string[],
): Promise<Set<string>> {
  const found = new Set<string>();
  if (ids.length === 0) return found;
  for (let i = 0; i < ids.length; i += ID_IN_CHUNK) {
    const chunk = ids.slice(i, i + ID_IN_CHUNK);
    const { data, error } = await sb
      .from("species_media")
      .select("species_id")
      .in("species_id", chunk)
      .in("media_type", [...PHOTO_MEDIA_TYPES]);
    if (error) throw new Error(`Medien-Laden fehlgeschlagen: ${error.message}`);
    for (const row of data ?? []) found.add(row.species_id as string);
  }
  return found;
}

async function countScoped(
  sb: SupabaseClient,
  scope: FoodScope,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  refine?: (query: any) => any,
): Promise<number> {
  let query = sb.from("species_profiles").select("species_id", { count: "exact", head: true });
  query = applyScopeFilter(query, scope);
  if (refine) query = refine(query);
  const { count, error } = await query;
  if (error) throw new Error(error.message);
  return count ?? 0;
}

export async function getTraitCoverage(
  scope: FoodScope,
  client?: SupabaseClient | null,
): Promise<TraitCoverage> {
  const sb = client ?? getSupabaseServerClient();
  if (!sb) {
    const scoped = listSteckbriefe().filter((i) => matchesDemoScope(i, scope));
    return {
      total: scoped.length,
      withColor: scoped.filter((i) => i.profile.colors.length > 0).length,
      withTaste: scoped.filter((i) => i.profile.tastes.length > 0).length,
      withUsda: scoped.filter((i) => i.profile.usda_hardiness_zones.length > 0).length,
      withShelfLife: scoped.filter(
        (i) =>
          i.profile.shelf_life_days_min != null || i.profile.shelf_life_days_max != null,
      ).length,
      withPhoto: scoped.filter((i) => i.media.length > 0).length,
      tier1: scoped.filter((i) => resolveDataTier(i.species.scientific_name) === 1).length,
      needsReview: scoped.filter((i) => resolveReviewStatus(i.profile) === "needs_review")
        .length,
    };
  }

  const [total, withColor, withTaste, withUsda, withShelfLife] = await Promise.all([
    countScoped(sb, scope),
    countScoped(sb, scope, (q) => q.neq("colors", "{}")),
    countScoped(sb, scope, (q) => q.neq("tastes", "{}")),
    countScoped(sb, scope, (q) => q.neq("usda_hardiness_zones", "{}")),
    countScoped(sb, scope, (q) =>
      q.or("shelf_life_days_min.not.is.null,shelf_life_days_max.not.is.null"),
    ),
  ]);

  let withPhoto = 0;
  const photoRes = await sb
    .from("species_media")
    .select("species_id", { count: "exact", head: true })
    .in("media_type", [...PHOTO_MEDIA_TYPES]);
  if (!photoRes.error) withPhoto = photoRes.count ?? 0;

  let tier1 = 0;
  let needsReview = total;
  if (tierColumnsAvailable !== false) {
    try {
      tier1 = await countScoped(sb, scope, (q) => q.eq("data_tier", 1));
      needsReview = await countScoped(sb, scope, (q) => q.eq("review_status", "needs_review"));
      tierColumnsAvailable = true;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (isMissingTierColumn(message)) tierColumnsAvailable = false;
    }
  }
  if (tierColumnsAvailable === false) {
    const { count } = await sb
      .from("species")
      .select("id", { count: "exact", head: true })
      .in("scientific_name", [...TIER1_SCIENTIFIC_NAMES]);
    tier1 = count ?? 0;
    needsReview = total;
  }

  return {
    total,
    withColor,
    withTaste,
    withUsda,
    withShelfLife,
    withPhoto,
    tier1,
    needsReview,
  };
}

async function fetchPagedProfiles(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  makeQuery: () => any,
): Promise<ProfileJoinRow[]> {
  const size = 500;
  const rows: ProfileJoinRow[] = [];
  for (let from = 0; ; from += size) {
    const { data, error } = await makeQuery().range(from, from + size - 1);
    if (error) throw new Error(`Katalogsuche fehlgeschlagen: ${error.message}`);
    const batch = (data ?? []) as unknown as ProfileJoinRow[];
    rows.push(...batch);
    if (batch.length < size) break;
  }
  return rows;
}

function applySpeciesIdFilter(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  query: any,
  ids: string[] | undefined,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
): any {
  if (!ids) return query;
  if (ids.length === 0) return query.eq("species_id", "00000000-0000-0000-0000-000000000000");
  return query.in("species_id", ids);
}

function applySearchFilters(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  query: any,
  search: SearchState,
  nameIds: string[] = [],
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
): any {
  const q = search.query.trim();
  const f = search.filters;
  let next = query;

  if (q) {
    const safe = q.replace(/[%_,.()]/g, " ").trim();
    if (safe) {
      const pattern = `%${safe}%`;
      const quoted = `"${pattern.replace(/"/g, "")}"`;
      if (nameIds.length > 0 && nameIds.length <= ID_IN_CHUNK) {
        next = next.or(
          `search_document.ilike.${quoted},species_id.in.(${nameIds.join(",")})`,
        );
      } else {
        next = next.ilike("search_document", pattern);
      }
    }
  }
  if (typeof f.family === "string" && f.family) {
    next = next.ilike("species.genera.families.scientific_name", `%${f.family}%`);
  }
  if (typeof f.genus === "string" && f.genus) {
    next = next.ilike("species.genera.scientific_name", `%${f.genus}%`);
  }
  if (typeof f.where_to_find === "string" && f.where_to_find) {
    next = next.ilike("where_to_find", `%${f.where_to_find}%`);
  }
  if (typeof f.distribution === "string" && f.distribution) {
    next = next.ilike("distribution", `%${f.distribution}%`);
  }
  const resilient = traitModeOf(search.traitMode) === "resilient";
  if (typeof f.color === "string" && f.color) {
    // Aliase (rot/red/…) — overlaps trifft jeden Token im colors-Array
    const tokens = colorFilterTokens(f.color);
    if (resilient && tokens.length > 0) {
      next = next.or(`colors.ov.{${tokens.join(",")}},colors.eq.{}`);
    } else if (tokens.length === 1) {
      next = next.contains("colors", [tokens[0]]);
    } else if (tokens.length > 1) {
      next = next.overlaps("colors", tokens);
    }
  }
  if (typeof f.use === "string" && f.use) {
    next = next.contains("uses", [f.use]);
  }
  if (typeof f.used_parts === "string" && f.used_parts) {
    next = next.contains("used_parts", [f.used_parts]);
  }
  if (typeof f.rarity === "string" && f.rarity) {
    next = next.eq("rarity", f.rarity);
  }
  if (Array.isArray(f.growth_form) && f.growth_form.length > 0) {
    next = next.overlaps("growth_forms", f.growth_form);
  }
  if (Array.isArray(f.taste) && f.taste.length > 0) {
    if (resilient) {
      next = next.or(`tastes.ov.{${f.taste.join(",")}},tastes.eq.{}`);
    } else {
      next = next.overlaps("tastes", f.taste);
    }
  }
  if (Array.isArray(f.usda_zones) && f.usda_zones.length > 0) {
    const zones = f.usda_zones.map((z) => Number(z)).filter((z) => Number.isFinite(z));
    if (resilient && zones.length > 0) {
      next = next.or(
        `usda_hardiness_zones.ov.{${zones.join(",")}},usda_hardiness_zones.eq.{}`,
      );
    } else if (zones.length > 0) {
      next = next.overlaps("usda_hardiness_zones", zones);
    }
  }
  if (f.shelf_life && typeof f.shelf_life === "object" && !Array.isArray(f.shelf_life)) {
    const min = Number(f.shelf_life.min);
    const max = Number(f.shelf_life.max);
    const parts: string[] = [];
    if (Number.isFinite(min)) parts.push(`shelf_life_days_max.gte.${min}`);
    if (Number.isFinite(max)) parts.push(`shelf_life_days_min.lte.${max}`);
    if (parts.length > 0) {
      if (resilient) {
        next = next.or(
          `and(${parts.join(",")}),and(shelf_life_days_min.is.null,shelf_life_days_max.is.null)`,
        );
      } else {
        if (Number.isFinite(min)) next = next.gte("shelf_life_days_max", min);
        if (Number.isFinite(max)) next = next.lte("shelf_life_days_min", max);
      }
    }
  }
  if (f.size && typeof f.size === "object" && !Array.isArray(f.size)) {
    const min = Number(f.size.min);
    const max = Number(f.size.max);
    if (Number.isFinite(min)) next = next.gte("fruit_size_cm_max", min);
    if (Number.isFinite(max)) next = next.lte("fruit_size_cm_min", max);
  }
  return next;
}

function scopeCountsEnvPayload(): ScopeCounts["env"] {
  const d = getSupabaseEnvDiagnostics();
  return {
    urlSource: d.resolvedUrlSource,
    keySource: d.resolvedKeySource,
    keyKind: d.resolvedKeyKind,
    hasSupabaseUrl: d.hasSupabaseUrl,
    hasServiceRoleKey: d.hasServiceRoleKey,
    hasSecretKey: d.hasSecretKey,
    hasAnonKey: d.hasAnonKey,
    hasPublishableKey: d.hasPublishableKey,
  };
}

export async function getScopeCounts(
  client?: SupabaseClient | null,
): Promise<ScopeCounts> {
  let sb: SupabaseClient;
  try {
    sb = client ?? getSupabaseServerClient();
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error("[catalog/counts] Supabase-Env/Client:", message);
    return {
      fruits: 0,
      all: 0,
      source: "error",
      error: message,
      env: scopeCountsEnvPayload(),
    };
  }

  const resolved = getServerEnvResolution();
  const [allRes, fruitRes] = await Promise.all([
    sb.from("species_profiles").select("species_id", { count: "exact", head: true }),
    sb
      .from("species_profiles")
      .select("species_id", { count: "exact", head: true })
      .overlaps("used_parts", [...FRUIT_USED_PARTS]),
  ]);

  if (allRes.error || fruitRes.error) {
    const message = [allRes.error?.message, fruitRes.error?.message]
      .filter(Boolean)
      .join(" | ");
    console.error("[catalog/counts] Query-Fehler:", message, {
      all: allRes.error,
      fruit: fruitRes.error,
      env: resolved.ok
        ? { urlSource: resolved.urlSource, keySource: resolved.keySource, keyKind: resolved.keyKind }
        : resolved.diagnostics,
    });
    return {
      fruits: 0,
      all: 0,
      source: "error",
      error: message,
      env: scopeCountsEnvPayload(),
    };
  }

  return {
    all: allRes.count ?? 0,
    fruits: fruitRes.count ?? 0,
    source: "supabase",
    env: scopeCountsEnvPayload(),
  };
}

export async function searchCatalog(
  params: CatalogSearchParams,
  client?: SupabaseClient | null,
): Promise<CatalogSearchResult> {
  const page = Math.max(1, params.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, params.pageSize ?? DEFAULT_PAGE_SIZE));
  const offset = (page - 1) * pageSize;
  const sb = client ?? getSupabaseServerClient();

  if (!sb) {
    const scoped = listSteckbriefe().filter((i) => matchesDemoScope(i, params.scope));
    const filtered = applyDemoFilters(scoped, params.search);
    const slice = filtered.slice(offset, offset + pageSize);
    const items = slice.map((item) => demoToListItem(item, params.search));
    return {
      items,
      total: filtered.length,
      page,
      pageSize,
      scope: params.scope,
      source: "demo",
      coverage: await getTraitCoverage(params.scope, null),
      unreviewedIncluded: items.filter((item) => item.matchKind === "unreviewed").length,
    };
  }

  let constrainedIds = params.search.speciesIds;
  let countryDistributionFallback = false;
  if (typeof params.search.filters.countries === "string" && params.search.filters.countries) {
    const countryIds = await speciesIdsForCountry(sb, params.search.filters.countries);
    if (countryIds.length === 0) {
      countryDistributionFallback = true;
    } else {
      constrainedIds = intersectSpeciesIds(constrainedIds, countryIds);
    }
  }
  if (constrainedIds && constrainedIds.length === 0) {
    return {
      items: [],
      total: 0,
      page,
      pageSize,
      scope: params.scope,
      source: "supabase",
    };
  }

  const nameIds = params.search.query.trim()
    ? await speciesIdsForQuery(sb, params.search.query)
    : [];
  if (tierColumnsAvailable === null) {
    const probe = await sb.from("species_profiles").select("data_tier").limit(1);
    tierColumnsAvailable = !probe.error;
  }
  const strictPhoto =
    Boolean(params.search.photoOnly) && traitModeOf(params.search.traitMode) === "strict";
  const select = profileSelect(strictPhoto);
  const coverage = await getTraitCoverage(params.scope, sb);

  const makeBaseQuery = (opts?: { skipText?: boolean; ids?: string[] }) => {
    let query = sb.from("species_profiles").select(select, { count: "exact" });
    query = applyScopeFilter(query, params.scope);
    query = applyPhotoFilter(query, strictPhoto);
    if (
      countryDistributionFallback &&
      typeof params.search.filters.countries === "string" &&
      params.search.filters.countries
    ) {
      const terms = countrySearchTerms(params.search.filters.countries);
      if (terms.length === 1) {
        query = query.ilike("distribution", `%${terms[0]}%`);
      } else if (terms.length > 1) {
        query = query.or(
          terms.map((term) => `distribution.ilike."%${term}%"`).join(","),
        );
      }
    }
    const searchForFilters = opts?.skipText
      ? { ...params.search, query: "" }
      : params.search;
    query = applySearchFilters(
      query,
      searchForFilters,
      opts?.skipText ? [] : nameIds.length <= ID_IN_CHUNK ? nameIds : [],
    );
    query = applySpeciesIdFilter(query, opts?.ids ?? constrainedIds);
    return query.order("species_id", { ascending: true });
  };

  const needsNameMerge = nameIds.length > ID_IN_CHUNK;
  const needsIdChunks = Boolean(
    constrainedIds && constrainedIds.length > ID_IN_CHUNK,
  );

  if (needsNameMerge || needsIdChunks) {
    const byId = new Map<string, ProfileJoinRow>();
    const idChunks =
      constrainedIds && constrainedIds.length > ID_IN_CHUNK
        ? Array.from(
            { length: Math.ceil(constrainedIds.length / ID_IN_CHUNK) },
            (_, i) =>
              constrainedIds!.slice(i * ID_IN_CHUNK, (i + 1) * ID_IN_CHUNK),
          )
        : [constrainedIds];

    for (const ids of idChunks) {
      const textRows = await fetchPagedProfiles(() =>
        makeBaseQuery({ ids: ids ?? undefined }),
      );
      for (const row of textRows) byId.set(row.species_id, row);

      if (needsNameMerge) {
        for (let i = 0; i < nameIds.length; i += ID_IN_CHUNK) {
          const nameChunk = nameIds.slice(i, i + ID_IN_CHUNK);
          const allowed = ids
            ? nameChunk.filter((id) => ids.includes(id))
            : nameChunk;
          if (allowed.length === 0) continue;
          const nameRows = await fetchPagedProfiles(() =>
            makeBaseQuery({ skipText: true, ids: allowed }),
          );
          for (const row of nameRows) byId.set(row.species_id, row);
        }
      }
    }

    const rows = [...byId.values()].sort((a, b) =>
      a.species_id.localeCompare(b.species_id),
    );
    const slice = rows.slice(offset, offset + pageSize);
    const photos = await speciesIdsWithPhoto(
      sb,
      slice.map((row) => row.species_id),
    );
    const items = slice.map((row) =>
      toListItem(row, params.search, photos.has(row.species_id)),
    );
    return {
      items,
      total: rows.length,
      page,
      pageSize,
      scope: params.scope,
      source: "supabase",
      coverage,
      unreviewedIncluded: items.filter((item) => item.matchKind === "unreviewed").length,
    };
  }

  const query = makeBaseQuery().range(offset, offset + pageSize - 1);
  const { data, error, count } = await query;
  if (error) {
    if (tierColumnsAvailable !== false && isMissingTierColumn(error.message)) {
      tierColumnsAvailable = false;
      return searchCatalog(params, sb);
    }
    throw new Error(`Katalogsuche fehlgeschlagen: ${error.message}`);
  }

  const rows = (data ?? []) as unknown as ProfileJoinRow[];
  const photos = await speciesIdsWithPhoto(
    sb,
    rows.map((row) => row.species_id),
  );
  const items = rows.map((row) =>
    toListItem(row, params.search, photos.has(row.species_id)),
  );
  return {
    items,
    total: count ?? rows.length,
    page,
    pageSize,
    scope: params.scope,
    source: "supabase",
    coverage,
    unreviewedIncluded: items.filter((item) => item.matchKind === "unreviewed").length,
  };
}

function asSpeciesIdRows(
  query: PromiseLike<unknown>,
): PromiseLike<{
  data: { species_id: string }[] | null;
  error: { message: string } | null;
}> {
  return query as PromiseLike<{
    data: { species_id: string }[] | null;
    error: { message: string } | null;
  }>;
}

function streamSelect(photoJoin: boolean): string {
  const base = `species_id,
  species!inner (
    id,
    genera!inner (
      scientific_name,
      families!inner ( scientific_name )
    )
  )`;
  if (!photoJoin) return base;
  return base.replace(
    "species!inner (",
    `species!inner (
    species_media!inner (
      id,
      media_type
    ),`,
  );
}

export async function listBookStreamIds(
  params: CatalogSearchParams,
  client?: SupabaseClient | null,
): Promise<BookStreamResult> {
  const sb = client ?? getSupabaseServerClient();

  if (!sb) {
    const scoped = listSteckbriefe().filter((i) => matchesDemoScope(i, params.scope));
    const filtered = applyDemoFilters(scoped, params.search);
    const ids = filtered.map((item) => item.species.id);
    return {
      ids,
      total: ids.length,
      scope: params.scope,
      source: "demo",
      coverage: await getTraitCoverage(params.scope, null),
    };
  }

  let constrainedIds = params.search.speciesIds;
  let countryDistributionFallback = false;
  if (typeof params.search.filters.countries === "string" && params.search.filters.countries) {
    const countryIds = await speciesIdsForCountry(sb, params.search.filters.countries);
    if (countryIds.length === 0) {
      countryDistributionFallback = true;
    } else {
      constrainedIds = intersectSpeciesIds(constrainedIds, countryIds);
    }
  }
  if (constrainedIds && constrainedIds.length === 0) {
    return {
      ids: [],
      total: 0,
      scope: params.scope,
      source: "supabase",
    };
  }

  const nameIds = params.search.query.trim()
    ? await speciesIdsForQuery(sb, params.search.query)
    : [];
  if (tierColumnsAvailable === null) {
    const probe = await sb.from("species_profiles").select("data_tier").limit(1);
    tierColumnsAvailable = !probe.error;
  }
  const strictPhoto =
    Boolean(params.search.photoOnly) && traitModeOf(params.search.traitMode) === "strict";
  const select = streamSelect(strictPhoto);
  const coverage = await getTraitCoverage(params.scope, sb);

  const makeBaseQuery = (opts?: { skipText?: boolean; ids?: string[] }) => {
    let query = sb.from("species_profiles").select(select);
    query = applyScopeFilter(query, params.scope);
    query = applyPhotoFilter(query, strictPhoto);
    if (
      countryDistributionFallback &&
      typeof params.search.filters.countries === "string" &&
      params.search.filters.countries
    ) {
      const terms = countrySearchTerms(params.search.filters.countries);
      if (terms.length === 1) {
        query = query.ilike("distribution", `%${terms[0]}%`);
      } else if (terms.length > 1) {
        query = query.or(
          terms.map((term) => `distribution.ilike."%${term}%"`).join(","),
        );
      }
    }
    const searchForFilters = opts?.skipText
      ? { ...params.search, query: "" }
      : params.search;
    query = applySearchFilters(
      query,
      searchForFilters,
      opts?.skipText ? [] : nameIds.length <= ID_IN_CHUNK ? nameIds : [],
    );
    query = applySpeciesIdFilter(query, opts?.ids ?? constrainedIds);
    return query.order("species_id", { ascending: true });
  };

  const needsNameMerge = nameIds.length > ID_IN_CHUNK;
  const needsIdChunks = Boolean(
    constrainedIds && constrainedIds.length > ID_IN_CHUNK,
  );

  const idSet = new Set<string>();
  if (needsNameMerge || needsIdChunks) {
    const idChunks =
      constrainedIds && constrainedIds.length > ID_IN_CHUNK
        ? Array.from(
            { length: Math.ceil(constrainedIds.length / ID_IN_CHUNK) },
            (_, i) =>
              constrainedIds!.slice(i * ID_IN_CHUNK, (i + 1) * ID_IN_CHUNK),
          )
        : [constrainedIds];

    for (const ids of idChunks) {
      const textRows = await fetchAllRows<{ species_id: string }>((from, to) =>
        asSpeciesIdRows(makeBaseQuery({ ids: ids ?? undefined }).range(from, to)),
      );
      for (const row of textRows) idSet.add(row.species_id);

      if (needsNameMerge) {
        for (let i = 0; i < nameIds.length; i += ID_IN_CHUNK) {
          const nameChunk = nameIds.slice(i, i + ID_IN_CHUNK);
          const allowed = ids
            ? nameChunk.filter((id) => ids.includes(id))
            : nameChunk;
          if (allowed.length === 0) continue;
          const nameRows = await fetchAllRows<{ species_id: string }>((from, to) =>
            asSpeciesIdRows(
              makeBaseQuery({ skipText: true, ids: allowed }).range(from, to),
            ),
          );
          for (const row of nameRows) idSet.add(row.species_id);
        }
      }
    }
  } else {
    const rows = await fetchAllRows<{ species_id: string }>((from, to) =>
      asSpeciesIdRows(makeBaseQuery().range(from, to)),
    );
    for (const row of rows) idSet.add(row.species_id);
  }

  const ids = [...idSet].sort((a, b) => a.localeCompare(b));
  return {
    ids,
    total: ids.length,
    scope: params.scope,
    source: "supabase",
    coverage,
  };
}

export function bookMetaFromStream(
  ids: string[],
  speciesId: string,
): BookLeafMeta {
  const index = ids.indexOf(speciesId);
  if (index < 0) {
    return {
      pageNumber: 0,
      pageCount: ids.length,
      prevId: null,
      nextId: ids[0] ?? null,
    };
  }
  return {
    pageNumber: index + 1,
    pageCount: Math.max(ids.length, 1),
    prevId: index > 0 ? ids[index - 1] : null,
    nextId: index < ids.length - 1 ? ids[index + 1] : null,
  };
}

export async function getSteckbriefLive(
  speciesId: string,
  client?: SupabaseClient | null,
): Promise<SteckbriefResult> {
  const sb = client ?? getSupabaseServerClient();
  if (!sb) {
    const demo = steckbriefFromDemo(speciesId);
    return { data: demo ? applySamplePageOverlay(demo) : demo, source: "demo" };
  }

  if (tierColumnsAvailable === null) {
    const probe = await sb.from("species_profiles").select("data_tier").limit(1);
    tierColumnsAvailable = !probe.error;
  }
  const { data: profileRow, error } = await sb
    .from("species_profiles")
    .select(profileSelect(false))
    .eq("species_id", speciesId)
    .maybeSingle();

  if (error) {
    if (tierColumnsAvailable !== false && isMissingTierColumn(error.message)) {
      tierColumnsAvailable = false;
      return getSteckbriefLive(speciesId, sb);
    }
    throw new Error(`Steckbrief-Laden fehlgeschlagen: ${error.message}`);
  }
  if (!profileRow) {
    const demo = steckbriefFromDemo(speciesId);
    return {
      data: demo ? applySamplePageOverlay(demo) : demo,
      source: demo ? "demo" : "supabase",
    };
  }

  const row = profileRow as unknown as ProfileJoinRow;
  const sp = row.species;
  const genus = sp.genera;
  const family = genus.families;

  const [synRes, regRes, relatedRes, mediaRes, vernRes] = await Promise.all([
    sb
      .from("taxonomic_synonyms")
      .select("id, species_id, synonym_name, synonym_type, authorship")
      .eq("species_id", speciesId),
    sb
      .from("species_regions")
      .select(
        "id, species_id, region_id, relation, notes, regions(id, parent_id, region_type, name, name_de, iso_code)",
      )
      .eq("species_id", speciesId),
    row.related_species_ids?.length
      ? sb
          .from("species")
          .select("id, scientific_name")
          .in("id", row.related_species_ids)
      : Promise.resolve({ data: [] as { id: string; scientific_name: string }[], error: null }),
    sb
      .from("species_media")
      .select(
        "id, species_id, media_type, url, caption, is_primary, is_cover, sort_order, source, source_name, external_id, license, attribution, taxon_id, needs_review",
      )
      .eq("species_id", speciesId)
      .order("sort_order", { ascending: true })
      .then(async (res) => {
        if (!res.error) return res;
        const provenance = await sb
          .from("species_media")
          .select(
            "id, species_id, media_type, url, caption, is_primary, sort_order, source_name, license, attribution, taxon_id",
          )
          .eq("species_id", speciesId)
          .order("sort_order", { ascending: true });
        if (!provenance.error) return provenance;
        return sb
          .from("species_media")
          .select("id, species_id, media_type, url, caption, is_primary, sort_order")
          .eq("species_id", speciesId)
          .order("sort_order", { ascending: true });
      }),
    sb
      .from("vernacular_names")
      .select("id, species_id, name, language_code, is_preferred")
      .eq("species_id", speciesId),
  ]);

  const regions = (regRes.data ?? []).map((r) => {
    const regionRaw = r.regions as unknown;
    const region = Array.isArray(regionRaw) ? regionRaw[0] : regionRaw;
    return {
      id: r.id as string,
      species_id: r.species_id as string,
      region_id: r.region_id as string,
      relation: r.relation as SpeciesSteckbrief["regions"][number]["relation"],
      notes: (r.notes as string | null) ?? null,
      region: region
        ? {
            id: (region as { id: string }).id,
            parent_id: (region as { parent_id: string | null }).parent_id,
            region_type: (region as { region_type: "continent" | "country" | "area" })
              .region_type,
            name: (region as { name: string }).name,
            name_de: (region as { name_de: string | null }).name_de,
            iso_code: (region as { iso_code: string | null }).iso_code,
          }
        : undefined,
    };
  });

  const data: SpeciesSteckbrief = {
    species: {
      id: sp.id,
      genus_id: sp.genus_id,
      scientific_name: sp.scientific_name,
      authorship: sp.authorship,
      rank: sp.rank,
      is_accepted: sp.is_accepted,
      description: sp.description,
    },
    family: {
      id: family.id,
      scientific_name: family.scientific_name,
      name_de: family.name_de,
      name_en: family.name_en,
    },
    genus: {
      id: genus.id,
      family_id: genus.family_id,
      scientific_name: genus.scientific_name,
      name_de: genus.name_de,
    },
    vernacular_names: (vernRes.data ?? []).map((n) => ({
      id: n.id as string,
      species_id: n.species_id as string,
      name: n.name as string,
      language_code: (n.language_code as string) ?? "de",
      is_preferred: Boolean(n.is_preferred),
    })),
    synonyms: (synRes.data ?? []).map((s) => ({
      id: s.id as string,
      species_id: s.species_id as string,
      synonym_name: s.synonym_name as string,
      synonym_type: (s.synonym_type as string) ?? "other",
    })),
    profile: {
      species_id: row.species_id,
      where_to_find: row.where_to_find,
      distribution: row.distribution,
      usda_hardiness_zones: row.usda_hardiness_zones ?? [],
      growth_forms: (row.growth_forms ?? []) as GrowthForm[],
      colors: row.colors ?? [],
      size_label: row.size_label,
      fruit_size_cm_min: row.fruit_size_cm_min,
      fruit_size_cm_max: row.fruit_size_cm_max,
      plant_height_m_min: row.plant_height_m_min,
      plant_height_m_max: row.plant_height_m_max,
      tastes: row.tastes ?? [],
      uses: row.uses ?? [],
      used_parts: row.used_parts ?? [],
      shelf_life_days_min: row.shelf_life_days_min,
      shelf_life_days_max: row.shelf_life_days_max,
      storage_notes: row.storage_notes,
      seed_count_min: row.seed_count_min,
      seed_count_max: row.seed_count_max,
      seed_count_notes: row.seed_count_notes,
      rarity: row.rarity,
      unique_feature: row.unique_feature,
      related_species_ids: row.related_species_ids ?? [],
      data_tier: resolveDataTier(sp.scientific_name, row.data_tier),
      review_status: resolveReviewStatus(
        {
          colors: row.colors ?? [],
          tastes: row.tastes ?? [],
          usda_hardiness_zones: row.usda_hardiness_zones ?? [],
          shelf_life_days_min: row.shelf_life_days_min,
          shelf_life_days_max: row.shelf_life_days_max,
        },
        row.review_status,
      ),
    },
    regions,
    media: (mediaRes.data ?? []).map((raw) => {
      const m = raw as {
        id: string;
        species_id: string;
        media_type: string;
        url: string;
        caption: string | null;
        is_primary: boolean;
        is_cover?: boolean | null;
        source?: string | null;
        source_name?: string | null;
        external_id?: string | null;
        license?: string | null;
        attribution?: string | null;
        taxon_id?: string | null;
        needs_review?: boolean | null;
      };
      return {
        id: m.id,
        species_id: m.species_id,
        media_type: m.media_type ?? "image",
        url: m.url ?? "",
        caption: m.caption ?? null,
        is_primary: Boolean(m.is_primary),
        is_cover: Boolean(m.is_cover),
        source: m.source ?? null,
        source_name: m.source_name ?? null,
        external_id: m.external_id ?? null,
        license: m.license ?? null,
        attribution: m.attribution ?? null,
        taxon_id: m.taxon_id ?? null,
        needs_review: m.needs_review ?? undefined,
      };
    }),
    related: (relatedRes.data ?? []).map((r) => ({
      id: r.id,
      scientific_name: r.scientific_name,
    })),
  };

  return { data: applySamplePageOverlay(data), source: "supabase" };
}

export async function getBookLeafMeta(
  speciesId: string,
  usedParts: string[] | null | undefined,
  client?: SupabaseClient | null,
): Promise<BookLeafMeta> {
  const fruitLeaf = hasFruitParts(usedParts);
  const sb = client ?? getSupabaseServerClient();

  if (!sb) {
    const scoped = listSteckbriefe().filter((item) =>
      fruitLeaf ? matchesDemoScope(item, "fruits") : true,
    );
    const index = scoped.findIndex((item) => item.species.id === speciesId);
    return {
      pageNumber: index >= 0 ? index + 1 : 1,
      pageCount: Math.max(scoped.length, 1),
      prevId: index > 0 ? scoped[index - 1].species.id : null,
      nextId:
        index >= 0 && index < scoped.length - 1
          ? scoped[index + 1].species.id
          : null,
    };
  }

  const scopedCount = () => {
    let query = sb
      .from("species_profiles")
      .select("species_id", { count: "exact", head: true });
    if (fruitLeaf) query = query.overlaps("used_parts", [...FRUIT_USED_PARTS]);
    return query;
  };

  const neighbor = (direction: "prev" | "next") => {
    let query = sb.from("species_profiles").select("species_id");
    if (fruitLeaf) query = query.overlaps("used_parts", [...FRUIT_USED_PARTS]);
    if (direction === "prev") {
      return query
        .lt("species_id", speciesId)
        .order("species_id", { ascending: false })
        .limit(1)
        .maybeSingle();
    }
    return query
      .gt("species_id", speciesId)
      .order("species_id", { ascending: true })
      .limit(1)
      .maybeSingle();
  };

  const [countRes, beforeRes, prevRes, nextRes] = await Promise.all([
    scopedCount(),
    (() => {
      let query = sb
        .from("species_profiles")
        .select("species_id", { count: "exact", head: true })
        .lte("species_id", speciesId);
      if (fruitLeaf) query = query.overlaps("used_parts", [...FRUIT_USED_PARTS]);
      return query;
    })(),
    neighbor("prev"),
    neighbor("next"),
  ]);

  return {
    pageNumber: Math.max(1, beforeRes.count ?? 1),
    pageCount: Math.max(1, countRes.count ?? 1),
    prevId: (prevRes.data?.species_id as string | undefined) ?? null,
    nextId: (nextRes.data?.species_id as string | undefined) ?? null,
  };
}

export async function getBookPageByNumber(
  pageNumber: number,
  fruitLeaf = true,
  client?: SupabaseClient | null,
  stream?: CatalogSearchParams,
): Promise<BookPageRef | null> {
  const page = Math.max(1, Math.floor(pageNumber));

  if (stream) {
    const listed = await listBookStreamIds(stream, client);
    const speciesId = listed.ids[page - 1];
    if (!speciesId) return null;
    const steckbrief = await getSteckbriefLive(speciesId, client);
    return {
      speciesId,
      scientificName: steckbrief.data?.species.scientific_name ?? "Art",
      pageNumber: page,
      pageCount: Math.max(listed.total, 1),
    };
  }

  const sb = client ?? getSupabaseServerClient();

  if (!sb) {
    const scoped = listSteckbriefe().filter((item) =>
      fruitLeaf ? matchesDemoScope(item, "fruits") : true,
    );
    const item = scoped[page - 1];
    if (!item) return null;
    return {
      speciesId: item.species.id,
      scientificName: item.species.scientific_name,
      pageNumber: page,
      pageCount: scoped.length,
    };
  }

  let countQuery = sb
    .from("species_profiles")
    .select("species_id", { count: "exact", head: true });
  if (fruitLeaf) countQuery = countQuery.overlaps("used_parts", [...FRUIT_USED_PARTS]);
  const countRes = await countQuery;
  const pageCount = Math.max(1, countRes.count ?? 1);
  if (page > pageCount) return null;

  let pageQuery = sb
    .from("species_profiles")
    .select("species_id, species!inner(scientific_name)")
    .order("species_id", { ascending: true })
    .range(page - 1, page - 1);
  if (fruitLeaf) pageQuery = pageQuery.overlaps("used_parts", [...FRUIT_USED_PARTS]);
  const { data, error } = await pageQuery;
  if (error) throw new Error(`Seitensprung fehlgeschlagen: ${error.message}`);
  const row = data?.[0] as
    | {
        species_id: string;
        species: { scientific_name: string } | { scientific_name: string }[];
      }
    | undefined;
  if (!row) return null;
  const species = Array.isArray(row.species) ? row.species[0] : row.species;
  return {
    speciesId: row.species_id,
    scientificName: species?.scientific_name ?? "Art",
    pageNumber: page,
    pageCount,
  };
}

function coordsForRegion(name: string | null | undefined, continent?: string | null) {
  const key = (name ?? "").toLowerCase().trim();
  if (key && REGION_COORDS[key]) return REGION_COORDS[key];
  const ckey = (continent ?? "").toLowerCase().trim();
  if (ckey && REGION_COORDS[ckey]) return REGION_COORDS[ckey];
  // stabile Streuung aus Name
  let hash = 0;
  for (const ch of key || ckey || "x") hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return {
    lat: 30 + (hash % 400) / 10,
    lng: -20 + ((hash >> 8) % 600) / 10,
  };
}

export async function searchSpots(
  params: CatalogSearchParams & { speciesId?: string | null },
  client?: SupabaseClient | null,
): Promise<CatalogSpotResult> {
  const page = Math.max(1, params.page ?? 1);
  const pageSize = Math.min(200, Math.max(1, params.pageSize ?? 80));
  const catalog = await searchCatalog(
    { ...params, page, pageSize },
    client,
  );

  const speciesIds = params.speciesId
    ? [params.speciesId]
    : catalog.items.map((i) => i.id);

  if (speciesIds.length === 0) {
    return { spots: [], total: 0, scope: params.scope, source: catalog.source };
  }

  const byId = new Map(catalog.items.map((i) => [i.id, i]));
  const sb = client ?? getSupabaseServerClient();

  if (!sb) {
    const demoSpots: CatalogSpot[] = [];
    for (const id of speciesIds) {
      const item = getSteckbriefById(id);
      if (!item) continue;
      if (!matchesDemoScope(item, params.scope)) continue;
      for (const sr of item.regions) {
        const regionName = sr.region?.name ?? "Region";
        const coords = coordsForRegion(regionName, sr.region?.name);
        demoSpots.push({
          id: `${sr.id}`,
          speciesId: id,
          speciesName: item.species.scientific_name,
          label: `${item.species.scientific_name} — ${regionName}`,
          coords,
          visibility: "public",
          observedAt: new Date().toISOString().slice(0, 10),
          continent: sr.region?.region_type === "continent" ? sr.region.name : undefined,
          country: sr.region?.region_type === "country" ? sr.region.name : undefined,
          relation: sr.relation,
          notes: sr.notes ?? undefined,
        });
      }
    }
    return {
      spots: demoSpots,
      total: demoSpots.length,
      scope: params.scope,
      source: "demo",
    };
  }

  const { data, error } = await sb
    .from("species_regions")
    .select(
      "id, species_id, relation, notes, regions(id, region_type, name, name_de, iso_code)",
    )
    .in("species_id", speciesIds)
    .limit(pageSize);

  if (error) {
    throw new Error(`Spot-Laden fehlgeschlagen: ${error.message}`);
  }

  const spots: CatalogSpot[] = [];
  for (const row of data ?? []) {
    const regionRaw = row.regions as unknown;
    const region = (Array.isArray(regionRaw) ? regionRaw[0] : regionRaw) as
      | {
          region_type: string;
          name: string;
          name_de: string | null;
        }
      | null;
    const item = byId.get(row.species_id as string);
    const speciesName = item?.scientificName ?? "Art";
    const regionName = region?.name_de ?? region?.name ?? "Region";
    const continent =
      region?.region_type === "continent" ? region.name : undefined;
    const country = region?.region_type === "country" ? region.name : undefined;
    spots.push({
      id: row.id as string,
      speciesId: row.species_id as string,
      speciesName,
      label: `${speciesName} — ${regionName}`,
      coords: coordsForRegion(regionName, continent),
      visibility: "public",
      observedAt: new Date().toISOString().slice(0, 10),
      continent,
      country,
      relation: row.relation as string,
      notes: (row.notes as string | null) ?? undefined,
    });
  }

  return {
    spots,
    total: spots.length,
    scope: params.scope,
    source: "supabase",
  };
}

export async function identifyCatalogMatches(
  queryText: string,
  scope: FoodScope,
  client?: SupabaseClient | null,
): Promise<
  {
    id: string;
    speciesId: string;
    scientificName: string;
    vernacularName?: string;
    confidence: number;
    reason: string;
    pro?: boolean;
  }[]
> {
  const q = queryText.trim();
  if (!q) return [];

  const result = await searchCatalog(
    {
      scope,
      search: { query: q, filters: {} },
      page: 1,
      pageSize: 8,
    },
    client,
  );

  const needle = q.toLowerCase();
  return result.items.map((item, idx) => {
    const name = item.scientificName.toLowerCase();
    let confidence = 0.42;
    let reason = "Ähnlichkeit";
    if (name === needle) {
      confidence = 0.96;
      reason = "Exakter Name";
    } else if (name.startsWith(needle) || needle.startsWith(name.split(" ")[0] ?? "")) {
      confidence = 0.82;
      reason = "Namenspräfix";
    } else if (name.includes(needle) || needle.includes(name.split(" ")[0] ?? "")) {
      confidence = 0.68;
      reason = "Teilstring";
    } else {
      confidence = Math.max(0.35, 0.62 - idx * 0.05);
      reason = "Katalogtreffer";
    }
    return {
      id: `live-${item.id}`,
      speciesId: item.id,
      scientificName: item.scientificName,
      confidence,
      reason,
      pro: idx >= 3,
    };
  });
}
