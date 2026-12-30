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
import { emptySearchState, intersectSpeciesIds, type SearchState } from "@/lib/filters";
import { colorFilterTokens, colorsMatchFilter } from "@/lib/fruit-colors";
import {
  getSteckbriefById,
  listSteckbriefe,
  type GrowthForm,
  type RarityLevel,
  type SpeciesMedia,
  type SpeciesSteckbrief,
} from "@/lib/species";
import {
  fruitMediaDisplayUrl,
  isLikelyFruitPhoto,
  isUsableImageUrl,
  PHOTO_MEDIA_TYPES,
  pickFruitPlate,
} from "@/lib/fruit-media";
import { applySamplePageOverlay, getSamplePage, SAMPLE_PAGES } from "@/lib/sample-pages";
import { loadCurrentProfileTranslation } from "@/lib/catalog/profile-translations";
import {
  DEFAULT_BOOK_LANGUAGE,
  DEFAULT_BOOK_SORT,
  parseBookLanguage,
  parseBookSort,
  pickVernacularName,
  sortBookKeys,
  type BookSortKey,
  type BookSortMode,
} from "@/lib/book-sort";
import {
  buildNameSearchIndex,
  fallbackVernacularEntries,
  foldName,
  languageCodesForLocale,
  resolveSearchLocale,
  matchNameIndex,
  speciesMatchScore,
  type SearchableSpecies,
} from "@/lib/vernacular-search";
import { getSupabaseEnvDiagnostics } from "@/lib/supabase/env";
import {
  BOOK_COVER_ID,
  activeBookPages,
  genusFromOutlookId,
  genusOutlookTitle,
  isGenusOutlookId,
} from "@/lib/book-pages";
import {
  bookSortShowsGenusOutlook,
  buildGenusOutlook,
  genusOfScientificName,
  insertGenusOutlookIds,
} from "@/lib/genus-coverage";
import type { GenusOutlookPayload } from "./types";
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
  BookLeafMetaResult,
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
  where_to_find?: string | null;
  distribution?: string | null;
  usda_hardiness_zones: number[] | null;
  growth_forms?: GrowthForm[] | null;
  colors: string[] | null;
  tastes: string[] | null;
  uses?: string[] | null;
  used_parts?: string[] | null;
  rarity?: RarityLevel | null;
  unique_feature?: string | null;
  fruit_size_cm_min?: number | null;
  fruit_size_cm_max?: number | null;
  shelf_life_days_min: number | null;
  shelf_life_days_max: number | null;
  seed_count_min?: number | null;
  seed_count_max?: number | null;
  size_label?: string | null;
  storage_notes?: string | null;
  seed_count_notes?: string | null;
  plant_height_m_min?: number | null;
  plant_height_m_max?: number | null;
  related_species_ids?: string[] | null;
  pairings_notes?: string | null;
  pollination_notes?: string | null;
  care_notes?: string | null;
  years_to_fruit?: number | null;
  self_fertile?: boolean | null;
  data_tier?: number | null;
  review_status?: string | null;
  needs_media_refresh?: boolean | null;
  excluded?: boolean | null;
  fresh_rating?: number | null;
  processed_rating?: number | null;
  species: {
    id: string;
    scientific_name: string;
    authorship?: string | null;
    description?: string | null;
    rank?: string;
    is_accepted?: boolean;
    genus_id?: string;
    genera: {
      id?: string;
      scientific_name: string;
      family_id?: string;
      name_de?: string | null;
      families: {
        id?: string;
        scientific_name: string;
        name_de?: string | null;
        name_en?: string | null;
      };
    };
    species_media?: MediaJoinRow[] | MediaJoinRow | null;
  };
};

type MediaJoinRow = {
  id: string;
  media_type: string;
  url: string;
  caption?: string | null;
  is_primary?: boolean | null;
  is_cover?: boolean | null;
  sort_order?: number | null;
  license?: string | null;
  attribution?: string | null;
  needs_review?: boolean | null;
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
  pairings_notes,
  pollination_notes,
  care_notes,
  years_to_fruit,
  self_fertile,
  data_tier,
  review_status,
  needs_media_refresh,
  excluded,
  species!inner (
    id,
    scientific_name,
    authorship,
    description,
    rank,
    is_accepted,
    genus_id,
    species_media (
      id,
      media_type,
      url,
      caption,
      is_primary,
      is_cover,
      sort_order,
      license,
      attribution,
      needs_review
    ),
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

const PROFILE_SELECT_CORE = PROFILE_SELECT.replace(
  /    species_media \(\n(?:      .*\n)*    \),\n/,
  "",
);

const PROFILE_SELECT_CORE_BASE = PROFILE_SELECT_CORE.replace(
  "  data_tier,\n  review_status,\n",
  "",
);

let tierColumnsAvailable: boolean | null = null;
let mediaEmbedAvailable: boolean | null = null;
let enrichmentColumnsAvailable: boolean | null = null;
let cultureColumnsAvailable: boolean | null = null;
let excludedColumnAvailable: boolean | null = null;
let mediaRefreshColumnAvailable: boolean | null = null;

const CULTURE_SELECT_LINES = `  pairings_notes,
  pollination_notes,
  care_notes,
  years_to_fruit,
  self_fertile,
`;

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
  locale = "de",
): SpeciesSteckbrief[] {
  const q = search.query.trim().toLowerCase();
  const f = search.filters;

  return items.filter((item) => {
    if (item.profile.excluded) return false;
    if (search.reviewOnly && item.profile.review_status !== "reviewed") return false;
    if (search.mediaRefreshOnly && !item.profile.needs_media_refresh) return false;
    if (search.coreOnly) {
      const plate = plateFields(item.media);
      const flavor = item.profile.flavor_notes?.trim() ?? "";
      if (!plate.hasPhoto || !flavor || PLACEHOLDER_FLAVOR.test(flavor)) {
        return false;
      }
    }
    if (search.speciesIds) {
      if (!search.speciesIds.includes(item.species.id)) return false;
    }
    /* Demo-Steckbriefe haben keine Medien — Foto-Filter nur bei Live-Daten */
    if (q) {
      const searchable = items.map(demoSearchableSpecies);
      const genusLocked = searchable.some(
        (entry) => foldName(entry.genusName) === foldName(q),
      );
      const current = demoSearchableSpecies(item);
      if (speciesMatchScore(current, q, genusLocked, locale) === null) return false;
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
  photoOverride?: boolean,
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
  const plate = plateFields(mediaRowsOf(row));
  const hasPhoto = photoOverride ?? plate.hasPhoto;
  return {
    id: sp.id,
    scientificName: sp.scientific_name,
    authorship: sp.authorship ?? null,
    description: null,
    family: family.scientific_name,
    genus: genus.scientific_name,
    usedParts: row.used_parts ?? [],
    growthForms: (row.growth_forms ?? []) as GrowthForm[],
    rarity: row.rarity ?? null,
    distribution: null,
    colors: profile.colors,
    dataTier: resolveDataTier(sp.scientific_name, row.data_tier),
    reviewStatus: resolveReviewStatus(profile, row.review_status),
    hasPhoto,
    photoUrl: hasPhoto ? plate.photoUrl : null,
    photoFullUrl: hasPhoto ? plate.photoUrl : null,
    photoLicense: hasPhoto ? plate.photoLicense : null,
    photoAttribution: hasPhoto ? plate.photoAttribution : null,
    photoNeedsReview: hasPhoto ? plate.photoNeedsReview : undefined,
    tastes: profile.tastes,
    freshRating: row.fresh_rating ?? null,
    processedRating: row.processed_rating ?? null,
    missingTraits: missingTraits(profile, hasPhoto),
    matchKind: matchKindFor(search, profile, hasPhoto),
  };
}

function demoToListItem(
  item: SpeciesSteckbrief,
  search: SearchState,
  language = DEFAULT_BOOK_LANGUAGE,
): SpeciesListItem {
  const plate = plateFields(item.media);
  return {
    id: item.species.id,
    scientificName: item.species.scientific_name,
    authorship: item.species.authorship,
    description: null,
    family: item.family.scientific_name,
    genus: item.genus.scientific_name,
    usedParts: item.profile.used_parts,
    growthForms: item.profile.growth_forms,
    rarity: item.profile.rarity,
    distribution: null,
    colors: item.profile.colors,
    dataTier: resolveDataTier(item.species.scientific_name, item.profile.data_tier),
    reviewStatus: resolveReviewStatus(item.profile, item.profile.review_status),
    hasPhoto: plate.hasPhoto,
    photoUrl: fruitMediaDisplayUrl(plate.photoUrl, "thumb"),
    photoFullUrl: plate.photoUrl,
    photoLicense: plate.photoLicense,
    photoAttribution: plate.photoAttribution,
    photoNeedsReview: plate.photoNeedsReview,
    vernacularName: pickVernacularName(item.vernacular_names, language) || null,
    tastes: item.profile.tastes,
    missingTraits: missingTraits(item.profile, plate.hasPhoto),
    matchKind: matchKindFor(search, item.profile, plate.hasPhoto),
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

async function probeExcludedColumn(sb: SupabaseClient): Promise<boolean> {
  if (excludedColumnAvailable === true) return true;
  const probe = await sb.from("species_profiles").select("excluded").limit(1);
  excludedColumnAvailable = !probe.error;
  return excludedColumnAvailable;
}

async function visibleRelatedSpecies(
  sb: SupabaseClient,
  related: { id: string; scientific_name: string }[],
): Promise<{ id: string; scientific_name: string }[]> {
  if (related.length === 0) return related;
  const available = await probeExcludedColumn(sb);
  if (!available) return related;
  const { data, error } = await sb
    .from("species_profiles")
    .select("species_id")
    .in(
      "species_id",
      related.map((item) => item.id),
    )
    .eq("excluded", false);
  if (error) return related;
  const visible = new Set((data ?? []).map((row) => row.species_id as string));
  return related.filter((item) => visible.has(item.id));
}

export async function setSpeciesExcluded(
  speciesId: string,
  excluded: boolean,
  client?: SupabaseClient | null,
): Promise<void> {
  const sb = client ?? getSupabaseServerClient();
  if (!sb) {
    throw new Error("Ausblenden braucht die Live-Datenbank");
  }
  if (!excluded) {
    throw new Error("Nur Ausblenden ist erlaubt");
  }
  const available = await probeExcludedColumn(sb);
  if (!available) {
    throw new Error("Ausblenden ist noch nicht verfügbar");
  }
  const { data, error } = await sb
    .from("species_profiles")
    .update({ excluded: true })
    .eq("species_id", speciesId)
    .select("species_id")
    .maybeSingle();
  if (error) {
    throw new Error(error.message);
  }
  if (!data) {
    throw new Error("Art nicht gefunden");
  }
  bookStreamCache.clear();
}

async function probeMediaRefreshColumn(sb: SupabaseClient): Promise<boolean> {
  if (mediaRefreshColumnAvailable === true) return true;
  const probe = await sb.from("species_profiles").select("needs_media_refresh").limit(1);
  mediaRefreshColumnAvailable = !probe.error;
  return mediaRefreshColumnAvailable;
}

export async function setSpeciesNeedsMediaRefresh(
  speciesId: string,
  needsMediaRefresh: boolean,
  client?: SupabaseClient | null,
): Promise<void> {
  const sb = client ?? getSupabaseServerClient();
  if (!sb) {
    throw new Error("Bild-Nacharbeit braucht die Live-Datenbank");
  }
  const available = await probeMediaRefreshColumn(sb);
  if (!available) {
    throw new Error("Bild-Nacharbeit ist noch nicht verfügbar");
  }
  const { data, error } = await sb
    .from("species_profiles")
    .update({ needs_media_refresh: needsMediaRefresh })
    .eq("species_id", speciesId)
    .select("species_id")
    .maybeSingle();
  if (error) {
    throw new Error(error.message);
  }
  if (!data) {
    throw new Error("Art nicht gefunden");
  }
  bookStreamCache.clear();
}

const PLACEHOLDER_FLAVOR =
  /wenig bekannt|keine spezifischen|nicht dokumentiert|unklar|kaum beschrieben|wenig erforscht/i;

const PLACEHOLDER_FLAVOR_PATTERNS = [
  "%wenig bekannt%",
  "%keine spezifischen%",
  "%nicht dokumentiert%",
  "%unklar%",
  "%kaum beschrieben%",
  "%wenig erforscht%",
];

function applyCurationFilter(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  query: any,
  search: SearchState,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
): any {
  let next = query;
  if (excludedColumnAvailable) {
    next = next.eq("excluded", false);
  }
  if (search.reviewOnly && tierColumnsAvailable !== false) {
    next = next.eq("review_status", "reviewed");
  }
  if (search.mediaRefreshOnly && mediaRefreshColumnAvailable) {
    next = next.eq("needs_media_refresh", true);
  }
  if (search.coreOnly && enrichmentColumnsAvailable !== false) {
    next = next.not("flavor_notes", "is", null);
    next = next.neq("flavor_notes", "");
    for (const pattern of PLACEHOLDER_FLAVOR_PATTERNS) {
      next = next.not("flavor_notes", "ilike", pattern);
    }
  }
  return next;
}

function applyBookOrder(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  query: any,
  ascending = true,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
): any {
  return query
    .order("species(scientific_name)", { ascending })
    .order("species_id", { ascending });
}

function compareBookKeys(
  aName: string,
  aId: string,
  bName: string,
  bId: string,
): number {
  const byName = aName.localeCompare(bName, "en");
  if (byName !== 0) return byName;
  return aId.localeCompare(bId);
}

function nestedScientificName(
  species:
    | { scientific_name?: string | null }
    | { scientific_name?: string | null }[]
    | null
    | undefined,
): string {
  const row = Array.isArray(species) ? species[0] : species;
  return row?.scientific_name ?? "";
}

function mediaRowsOf(row: ProfileJoinRow): SpeciesMedia[] {
  const raw = row.species.species_media;
  const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
  return list.map((item) => ({
    id: item.id,
    species_id: row.species_id,
    media_type: item.media_type,
    url: item.url,
    caption: item.caption ?? null,
    is_primary: Boolean(item.is_primary),
    is_cover: Boolean(item.is_cover),
    license: item.license ?? null,
    attribution: item.attribution ?? null,
    needs_review: item.needs_review ?? undefined,
  }));
}

function plateFields(media: SpeciesMedia[]): {
  hasPhoto: boolean;
  photoUrl: string | null;
  photoLicense: string | null;
  photoAttribution: string | null;
  photoNeedsReview?: boolean;
} {
  const plate = pickFruitPlate(media);
  if (!plate || !isUsableImageUrl(plate.url)) {
    return {
      hasPhoto: false,
      photoUrl: null,
      photoLicense: null,
      photoAttribution: null,
    };
  }
  return {
    hasPhoto: true,
    photoUrl: plate.url,
    photoLicense: plate.license ?? null,
    photoAttribution: plate.attribution ?? null,
    photoNeedsReview: plate.needs_review === true,
  };
}

function demoSortKey(item: SpeciesSteckbrief, language: string): BookSortKey {
  return {
    id: item.species.id,
    scientificName: item.species.scientific_name,
    genusName: item.genus.scientific_name,
    familyName: item.family.scientific_name,
    vernacularName: pickVernacularName(item.vernacular_names, language),
    tastes: item.profile.tastes,
    usdaZones: item.profile.usda_hardiness_zones,
    hasPhoto: plateFields(item.media).hasPhoto,
    dataTier: resolveDataTier(item.species.scientific_name, item.profile.data_tier),
  };
}

function sortDemoBook(
  items: SpeciesSteckbrief[],
  sort: BookSortMode = DEFAULT_BOOK_SORT,
  language = DEFAULT_BOOK_LANGUAGE,
): SpeciesSteckbrief[] {
  const byId = new Map(items.map((item) => [item.species.id, item]));
  return sortBookKeys(
    items.map((item) => demoSortKey(item, language)),
    sort,
  )
    .map((id) => byId.get(id))
    .filter((item): item is SpeciesSteckbrief => Boolean(item));
}

function bookSortOf(params: CatalogSearchParams): BookSortMode {
  return parseBookSort(params.sort);
}

function bookLanguageOf(params: CatalogSearchParams): string {
  return parseBookLanguage(params.locale ?? params.language);
}

function demoSearchableSpecies(item: SpeciesSteckbrief): SearchableSpecies {
  return {
    id: item.species.id,
    scientificName: item.species.scientific_name,
    genusName: item.genus.scientific_name,
    familyName: item.family.scientific_name,
    familyAliases: [item.family.name_de, item.family.name_en].filter(
      (value): value is string => Boolean(value),
    ),
    synonyms: item.synonyms.map((syn) => syn.synonym_name),
    vernaculars: item.vernacular_names,
  };
}

type SpeciesNameRow = {
  id: string;
  scientific_name: string;
  genera?:
    | {
        scientific_name?: string | null;
        name_de?: string | null;
        families?:
          | {
              scientific_name?: string | null;
              name_de?: string | null;
              name_en?: string | null;
            }
          | {
              scientific_name?: string | null;
              name_de?: string | null;
              name_en?: string | null;
            }[]
          | null;
      }
    | {
        scientific_name?: string | null;
        name_de?: string | null;
        families?:
          | {
              scientific_name?: string | null;
              name_de?: string | null;
              name_en?: string | null;
            }
          | {
              scientific_name?: string | null;
              name_de?: string | null;
              name_en?: string | null;
            }[]
          | null;
      }[]
    | null;
};

function nestedOne<T>(value: T | T[] | null | undefined): T | null {
  if (!value) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

const NAME_INDEX_CACHE_MS = 5 * 60_000;
let nameIndexCache: { at: number; index: ReturnType<typeof buildNameSearchIndex> } | null =
  null;

async function loadNameSearchIndex(sb: SupabaseClient) {
  if (nameIndexCache && Date.now() - nameIndexCache.at < NAME_INDEX_CACHE_MS) {
    return nameIndexCache.index;
  }

  const [speciesRows, synonymRows, vernacularRows] = await Promise.all([
    fetchAllRows<SpeciesNameRow>((from, to) =>
      sb
        .from("species")
        .select(
          "id, scientific_name, genera!inner(scientific_name, name_de, families!inner(scientific_name, name_de, name_en))",
        )
        .range(from, to),
    ),
    fetchAllRows<{ species_id: string; synonym_name: string }>((from, to) =>
      sb.from("taxonomic_synonyms").select("species_id, synonym_name").range(from, to),
    ),
    fetchAllRows<{
      species_id: string;
      name: string;
      language_code?: string | null;
      is_preferred?: boolean | null;
    }>((from, to) =>
      sb
        .from("vernacular_names")
        .select("species_id, name, language_code, is_preferred")
        .range(from, to),
    ),
  ]);

  const byId = new Map<string, SearchableSpecies>();
  const byScientific = new Map<string, string[]>();
  const byGenus = new Map<string, string[]>();

  for (const row of speciesRows) {
    const genus = nestedOne(row.genera);
    const family = nestedOne(genus?.families);
    const scientificName = row.scientific_name ?? "";
    const genusName = genus?.scientific_name ?? "";
    const familyName = family?.scientific_name ?? "";
    const searchable: SearchableSpecies = {
      id: row.id,
      scientificName,
      genusName,
      familyName,
      familyAliases: [family?.name_de, family?.name_en, genus?.name_de].filter(
        (value): value is string => Boolean(value),
      ),
      synonyms: [],
      vernaculars: [],
    };
    byId.set(row.id, searchable);
    const sciKey = foldName(scientificName);
    const genusKey = foldName(genusName);
    if (sciKey) byScientific.set(sciKey, [...(byScientific.get(sciKey) ?? []), row.id]);
    if (genusKey) byGenus.set(genusKey, [...(byGenus.get(genusKey) ?? []), row.id]);
  }

  for (const row of synonymRows) {
    const species = byId.get(row.species_id);
    if (species && row.synonym_name?.trim()) species.synonyms.push(row.synonym_name);
  }
  for (const row of vernacularRows) {
    const species = byId.get(row.species_id);
    if (species && row.name?.trim()) {
      species.vernaculars.push({
        name: row.name,
        language_code: row.language_code,
        is_preferred: row.is_preferred,
      });
    }
  }

  for (const sample of Object.values(SAMPLE_PAGES)) {
    const ids = byScientific.get(foldName(sample.scientificName)) ?? [];
    for (const id of ids) {
      const species = byId.get(id);
      if (!species) continue;
      species.vernaculars.push({
        name: sample.vernacularDe,
        language_code: "de",
        is_preferred: true,
      });
      if (sample.familyNameDe) {
        species.familyAliases = [...(species.familyAliases ?? []), sample.familyNameDe];
      }
    }
  }

  for (const entry of fallbackVernacularEntries()) {
    const taxonKey = foldName(entry.taxon);
    const ids = byScientific.get(taxonKey) ?? byGenus.get(taxonKey) ?? [];
    for (const id of ids) {
      byId.get(id)?.vernaculars.push({ name: entry.name });
    }
  }

  const index = buildNameSearchIndex([...byId.values()]);
  nameIndexCache = { at: Date.now(), index };
  return index;
}

async function speciesIdsForQuery(
  sb: SupabaseClient,
  query: string,
  locale = "de",
): Promise<string[]> {
  const needle = foldName(query);
  if (needle.length < 2) return [];
  try {
    const { rankedCatalogSpeciesIds } = await import("@/lib/catalog/vernacular-suggest");
    return await rankedCatalogSpeciesIds(sb, query, locale);
  } catch {
    const index = await loadNameSearchIndex(sb);
    return matchNameIndex(index, query, locale);
  }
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

const CARD_SELECT = `
  species_id,
  usda_hardiness_zones,
  colors,
  tastes,
  shelf_life_days_min,
  shelf_life_days_max,
  data_tier,
  review_status,
  species!inner (
    id,
    scientific_name,
    species_media (
      id,
      media_type,
      url,
      caption,
      is_primary,
      is_cover,
      sort_order,
      license,
      attribution,
      needs_review
    ),
    genera!inner (
      scientific_name,
      families!inner (
        scientific_name
      )
    )
  )
`;

const CARD_SELECT_BASE = CARD_SELECT.replace(
  "  data_tier,\n  review_status,\n",
  "",
);

const CARD_SELECT_CORE = CARD_SELECT.replace(
  /    species_media \(\n(?:      .*\n)*    \),\n/,
  "",
);

const CARD_SELECT_CORE_BASE = CARD_SELECT_CORE.replace(
  "  data_tier,\n  review_status,\n",
  "",
);

function withoutCultureColumns(select: string): string {
  return cultureColumnsAvailable === false
    ? select.replace(CULTURE_SELECT_LINES, "")
    : select;
}

function profileSelect(photoJoin: boolean): string {
  const withMedia = mediaEmbedAvailable !== false;
  const base = withoutCultureColumns(
    withMedia
      ? tierColumnsAvailable === false
        ? PROFILE_SELECT_BASE
        : PROFILE_SELECT
      : tierColumnsAvailable === false
        ? PROFILE_SELECT_CORE_BASE
        : PROFILE_SELECT_CORE,
  );
  let selected =
    mediaRefreshColumnAvailable === false
      ? base.replace("  needs_media_refresh,\n", "")
      : base;
  if (excludedColumnAvailable === false) {
    selected = selected.replace("  excluded,\n", "");
  }
  if (!photoJoin) return selected;
  if (withMedia) {
    return selected.replace("    species_media (", "    species_media!inner (");
  }
  return selected.replace(
    "species!inner (",
    `species!inner (
    species_media!inner (
      id,
      media_type
    ),`,
  );
}

function cardSelect(photoJoin: boolean): string {
  const withMedia = mediaEmbedAvailable !== false;
  const base = withMedia
    ? tierColumnsAvailable === false
      ? CARD_SELECT_BASE
      : CARD_SELECT
    : tierColumnsAvailable === false
      ? CARD_SELECT_CORE_BASE
      : CARD_SELECT_CORE;
  if (!photoJoin) return base;
  if (withMedia) {
    return base.replace("    species_media (", "    species_media!inner (");
  }
  return base.replace(
    "species!inner (",
    `species!inner (
    species_media!inner (
      id,
      media_type
    ),`,
  );
}

function isMissingMediaEmbed(message: string | undefined): boolean {
  if (!message) return false;
  return /species_media|license|attribution|is_cover|needs_review/i.test(message);
}

function isMissingTierColumn(message: string | undefined): boolean {
  if (!message) return false;
  return /data_tier|review_status/i.test(message);
}

function isMissingCultureColumn(message: string | undefined): boolean {
  if (!message) return false;
  return /pairings_notes|pollination_notes|care_notes|years_to_fruit|self_fertile/i.test(
    message,
  );
}

function vernacularFallbackLocales(language: string): string[] {
  const locales = [parseBookLanguage(language)];
  if (!locales.includes("en")) locales.push("en");
  if (!locales.includes("de")) locales.push("de");
  return locales;
}

function vernacularFallbackCodes(language: string): Set<string> {
  return new Set(
    vernacularFallbackLocales(language).flatMap((locale) => languageCodesForLocale(locale)),
  );
}

function keepVernacularForFallback(
  languageCode: string | null | undefined,
  language: string,
): boolean {
  const code = (languageCode ?? "").trim().toLowerCase();
  if (!code) return true;
  const allowed = vernacularFallbackCodes(language);
  const mapped = resolveSearchLocale(code);
  return (
    allowed.has(code) ||
    allowed.has(code.slice(0, 2)) ||
    (mapped != null && vernacularFallbackLocales(language).includes(mapped))
  );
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

const PHOTO_ID_CACHE_MS = 60_000;
let photoIdCache: { at: number; ids: Set<string> } | null = null;

async function allPhotoSpeciesIds(sb: SupabaseClient): Promise<Set<string>> {
  if (photoIdCache && Date.now() - photoIdCache.at < PHOTO_ID_CACHE_MS) {
    return photoIdCache.ids;
  }
  const rows = await fetchAllRows<{ species_id: string; url?: string | null }>((from, to) =>
    sb
      .from("species_media")
      .select("species_id, url")
      .in("media_type", [...PHOTO_MEDIA_TYPES])
      .order("species_id")
      .range(from, to),
  );
  const ids = new Set(
    rows
      .filter((row) => !row.url || isUsableImageUrl(row.url))
      .map((row) => row.species_id),
  );
  photoIdCache = { at: Date.now(), ids };
  return ids;
}

const VERNACULAR_INDEX_CACHE_MS = 60_000;
const vernacularIndexCache = new Map<string, { at: number; names: Map<string, string> }>();

async function vernacularIndexForLocale(
  sb: SupabaseClient,
  locale: string,
): Promise<Map<string, string>> {
  const language = parseBookLanguage(locale);
  const cached = vernacularIndexCache.get(language);
  if (cached && Date.now() - cached.at < VERNACULAR_INDEX_CACHE_MS) {
    return cached.names;
  }
  const codes = [...vernacularFallbackCodes(language)];
  const rows = await fetchAllRows<{
    species_id: string;
    name: string;
    language_code?: string | null;
    is_preferred?: boolean | null;
  }>((from, to) =>
    sb
      .from("vernacular_names")
      .select("species_id, name, language_code, is_preferred")
      .in("language_code", codes)
      .order("species_id")
      .range(from, to),
  );
  const grouped = new Map<
    string,
    { name: string; language_code?: string | null; is_preferred?: boolean | null }[]
  >();
  for (const row of rows) {
    if (!row.name?.trim()) continue;
    const list = grouped.get(row.species_id) ?? [];
    list.push({
      name: row.name,
      language_code: row.language_code,
      is_preferred: row.is_preferred,
    });
    grouped.set(row.species_id, list);
  }
  const names = new Map<string, string>();
  for (const [speciesId, list] of grouped) {
    const picked = pickVernacularName(list, language);
    if (picked) names.set(speciesId, picked);
  }
  vernacularIndexCache.set(language, { at: Date.now(), names });
  return names;
}

async function vernacularNamesForSpecies(
  sb: SupabaseClient,
  ids: string[],
  locale: string,
): Promise<Map<string, string>> {
  const names = new Map<string, string>();
  if (ids.length === 0) return names;
  const language = parseBookLanguage(locale);
  const grouped = new Map<
    string,
    { name: string; language_code?: string | null; is_preferred?: boolean | null }[]
  >();
  for (let i = 0; i < ids.length; i += ID_IN_CHUNK) {
    const chunk = ids.slice(i, i + ID_IN_CHUNK);
    const { data, error } = await sb
      .from("vernacular_names")
      .select("species_id, name, language_code, is_preferred")
      .in("species_id", chunk);
    if (error) throw new Error(`Trivialnamen-Laden fehlgeschlagen: ${error.message}`);
    for (const row of data ?? []) {
      if (!keepVernacularForFallback(row.language_code as string | null, language)) {
        continue;
      }
      const speciesId = row.species_id as string;
      const list = grouped.get(speciesId) ?? [];
      list.push({
        name: (row.name as string) ?? "",
        language_code: (row.language_code as string | null) ?? language,
        is_preferred: Boolean(row.is_preferred),
      });
      grouped.set(speciesId, list);
    }
  }
  for (const [speciesId, list] of grouped) {
    const picked = pickVernacularName(list, language);
    if (picked) names.set(speciesId, picked);
  }
  return names;
}

let fallbackVernacularByTaxon: Map<string, string> | null = null;

function fallbackDisplayName(
  scientificName: string,
  genusName: string,
  locale: string,
): string | null {
  if (parseBookLanguage(locale) !== "de") return null;
  const sample = getSamplePage(scientificName);
  if (sample?.vernacularDe) return sample.vernacularDe;
  if (!fallbackVernacularByTaxon) {
    fallbackVernacularByTaxon = new Map();
    for (const entry of fallbackVernacularEntries()) {
      const key = foldName(entry.taxon);
      if (key && !fallbackVernacularByTaxon.has(key)) {
        fallbackVernacularByTaxon.set(key, entry.name);
      }
    }
  }
  return (
    fallbackVernacularByTaxon.get(foldName(scientificName)) ??
    fallbackVernacularByTaxon.get(foldName(genusName)) ??
    null
  );
}

async function decorateOverviewItems(
  sb: SupabaseClient,
  items: SpeciesListItem[],
  locale: string,
): Promise<SpeciesListItem[]> {
  const names = await vernacularNamesForSpecies(
    sb,
    items.map((item) => item.id),
    locale,
  );
  return items.map((item) => {
    const full = item.photoFullUrl ?? item.photoUrl;
    return {
      ...item,
      vernacularName:
        names.get(item.id) ??
        fallbackDisplayName(item.scientificName, item.genus, locale) ??
        item.vernacularName ??
        null,
      photoFullUrl: full,
      photoUrl: fruitMediaDisplayUrl(full, "thumb"),
    };
  });
}

async function scopedSpeciesIds(
  sb: SupabaseClient,
  scope: FoodScope,
): Promise<string[]> {
  await probeExcludedColumn(sb);
  const rows = await fetchAllRows<{ species_id: string }>((from, to) => {
    let query = sb.from("species_profiles").select("species_id");
    query = applyScopeFilter(query, scope);
    if (excludedColumnAvailable) query = query.eq("excluded", false);
    return query.order("species_id").range(from, to);
  });
  return rows.map((row) => row.species_id);
}

async function speciesIdsWithoutPhoto(
  sb: SupabaseClient,
  scope: FoodScope,
  constrainedIds?: string[],
): Promise<string[]> {
  const photos = await allPhotoSpeciesIds(sb);
  const pool = constrainedIds ?? (await scopedSpeciesIds(sb, scope));
  return pool.filter((id) => !photos.has(id));
}

const FRUIT_LIKELY_CACHE_MS = 60_000;
let fruitLikelyCache: { at: number; ids: Set<string> } | null = null;

async function attachMediaAudit(
  sb: SupabaseClient,
  media: SpeciesMedia[],
): Promise<SpeciesMedia[]> {
  if (media.length === 0) return media;
  const ids = media.map((item) => item.id);
  const byId = new Map<
    string,
    { category: string | null; fruit_score: number | null }
  >();
  for (let i = 0; i < ids.length; i += ID_IN_CHUNK) {
    const chunk = ids.slice(i, i + ID_IN_CHUNK);
    const { data, error } = await sb
      .from("species_media_audit")
      .select("media_id, category, fruit_score")
      .in("media_id", chunk);
    if (error) return media;
    for (const row of data ?? []) {
      if (!row.media_id) continue;
      byId.set(row.media_id as string, {
        category: (row.category as string | null) ?? null,
        fruit_score:
          typeof row.fruit_score === "number" ? row.fruit_score : null,
      });
    }
  }
  return media.map((item) => {
    const audit = byId.get(item.id);
    return audit
      ? { ...item, audit_category: audit.category, fruit_score: audit.fruit_score }
      : item;
  });
}

async function allLikelyFruitSpeciesIds(sb: SupabaseClient): Promise<Set<string>> {
  if (fruitLikelyCache && Date.now() - fruitLikelyCache.at < FRUIT_LIKELY_CACHE_MS) {
    return fruitLikelyCache.ids;
  }
  const rows = await fetchAllRows<{
    id: string;
    species_id: string;
    media_type: string | null;
    url: string | null;
    caption: string | null;
    alt_text?: string | null;
    is_primary: boolean | null;
    is_cover?: boolean | null;
  }>((from, to) =>
    sb
      .from("species_media")
      .select("id, species_id, media_type, url, caption, alt_text, is_primary, is_cover")
      .in("media_type", [...PHOTO_MEDIA_TYPES])
      .order("species_id")
      .range(from, to),
  );
  const media = await attachMediaAudit(
    sb,
    rows.map((row) => ({
      id: row.id,
      species_id: row.species_id,
      media_type: row.media_type ?? "image",
      url: row.url ?? "",
      caption: row.caption,
      alt_text: row.alt_text ?? null,
      is_primary: Boolean(row.is_primary),
      is_cover: Boolean(row.is_cover),
    })),
  );
  const bySpecies = new Map<string, SpeciesMedia[]>();
  for (const item of media) {
    const list = bySpecies.get(item.species_id) ?? [];
    list.push(item);
    bySpecies.set(item.species_id, list);
  }
  const ids = new Set<string>();
  for (const [speciesId, items] of bySpecies) {
    if (isLikelyFruitPhoto(pickFruitPlate(items))) ids.add(speciesId);
  }
  fruitLikelyCache = { at: Date.now(), ids };
  return ids;
}

async function speciesIdsWithLikelyFruitPhoto(
  sb: SupabaseClient,
  scope: FoodScope,
  constrainedIds?: string[],
): Promise<string[]> {
  const likely = await allLikelyFruitSpeciesIds(sb);
  const pool = constrainedIds ?? (await scopedSpeciesIds(sb, scope));
  return pool.filter((id) => likely.has(id));
}

async function speciesIdsWithPhotoInScope(
  sb: SupabaseClient,
  scope: FoodScope,
  constrainedIds?: string[],
): Promise<string[]> {
  const photos = await allPhotoSpeciesIds(sb);
  const pool = constrainedIds ?? (await scopedSpeciesIds(sb, scope));
  return pool.filter((id) => photos.has(id));
}

async function countScoped(
  sb: SupabaseClient,
  scope: FoodScope,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  refine?: (query: any) => any,
): Promise<number> {
  let query = sb.from("species_profiles").select("species_id", { count: "exact", head: true });
  query = applyScopeFilter(query, scope);
  if (excludedColumnAvailable) query = query.eq("excluded", false);
  if (refine) query = refine(query);
  const { count, error } = await query;
  if (error) throw new Error(error.message);
  return count ?? 0;
}

const TRAIT_COVERAGE_CACHE_MS = 60_000;
const traitCoverageCache = new Map<string, { at: number; value: TraitCoverage }>();

export async function getTraitCoverage(
  scope: FoodScope,
  client?: SupabaseClient | null,
): Promise<TraitCoverage> {
  const sb = client ?? getSupabaseServerClient();
  const cached = traitCoverageCache.get(scope);
  if (sb && cached && Date.now() - cached.at < TRAIT_COVERAGE_CACHE_MS) {
    return cached.value;
  }
  if (!sb) {
    const scoped = listSteckbriefe().filter(
      (i) => matchesDemoScope(i, scope) && !i.profile.excluded,
    );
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

  await probeExcludedColumn(sb);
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

  const value = {
    total,
    withColor,
    withTaste,
    withUsda,
    withShelfLife,
    withPhoto,
    tier1,
    needsReview,
  };
  traitCoverageCache.set(scope, { at: Date.now(), value });
  return value;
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
  const hideExcluded = await probeExcludedColumn(sb);
  let allQuery = sb.from("species_profiles").select("species_id", { count: "exact", head: true });
  let fruitQuery = sb
    .from("species_profiles")
    .select("species_id", { count: "exact", head: true })
    .overlaps("used_parts", [...FRUIT_USED_PARTS]);
  if (hideExcluded) {
    allQuery = allQuery.eq("excluded", false);
    fruitQuery = fruitQuery.eq("excluded", false);
  }
  const [allRes, fruitRes] = await Promise.all([allQuery, fruitQuery]);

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

async function hydrateCardRows(
  sb: SupabaseClient,
  ids: string[],
  photoJoin: boolean,
): Promise<ProfileJoinRow[]> {
  if (ids.length === 0) return [];
  const select = cardSelect(photoJoin);
  const byId = new Map<string, ProfileJoinRow>();
  for (let i = 0; i < ids.length; i += ID_IN_CHUNK) {
    const chunk = ids.slice(i, i + ID_IN_CHUNK);
    const { data, error } = await sb
      .from("species_profiles")
      .select(select)
      .in("species_id", chunk);
    if (error) {
      if (tierColumnsAvailable !== false && isMissingTierColumn(error.message)) {
        tierColumnsAvailable = false;
        return hydrateCardRows(sb, ids, photoJoin);
      }
      if (mediaEmbedAvailable !== false && isMissingMediaEmbed(error.message)) {
        mediaEmbedAvailable = false;
        return hydrateCardRows(sb, ids, photoJoin);
      }
      throw new Error(`Katalogseite fehlgeschlagen: ${error.message}`);
    }
    for (const row of (data ?? []) as unknown as ProfileJoinRow[]) {
      byId.set(row.species_id, row);
    }
  }
  return ids.map((id) => byId.get(id)).filter((row): row is ProfileJoinRow => Boolean(row));
}

export async function searchCatalog(
  params: CatalogSearchParams,
  client?: SupabaseClient | null,
): Promise<CatalogSearchResult> {
  const page = Math.max(1, params.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, params.pageSize ?? DEFAULT_PAGE_SIZE));
  const offset = (page - 1) * pageSize;
  const locale = bookLanguageOf(params);
  const sb = client ?? getSupabaseServerClient();

  if (!sb) {
    const scoped = sortDemoBook(
      listSteckbriefe().filter((i) => matchesDemoScope(i, params.scope)),
      "scientific",
      locale,
    );
    const filteredRaw = applyDemoFilters(scoped, params.search, locale);
    const filtered = params.search.query.trim()
      ? [...filteredRaw].sort((a, b) => {
          const rankA =
            speciesMatchScore(demoSearchableSpecies(a), params.search.query, false, locale) ??
            99;
          const rankB =
            speciesMatchScore(demoSearchableSpecies(b), params.search.query, false, locale) ??
            99;
          return (
            rankA - rankB ||
            a.species.scientific_name.localeCompare(b.species.scientific_name, "en")
          );
        })
      : sortDemoBook(filteredRaw, "scientific", locale);
    const slice = filtered.slice(offset, offset + pageSize);
    const items = slice.map((item) => {
      const listed = demoToListItem(item, params.search, locale);
      return {
        ...listed,
        vernacularName: pickVernacularName(item.vernacular_names, locale) || null,
      };
    });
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
  if (params.search.photoOpen) {
    constrainedIds = await speciesIdsWithoutPhoto(sb, params.scope, constrainedIds);
  } else if (params.search.fruitLikely) {
    constrainedIds = await speciesIdsWithLikelyFruitPhoto(
      sb,
      params.scope,
      constrainedIds,
    );
  } else if (params.search.coreOnly) {
    constrainedIds = await speciesIdsWithPhotoInScope(
      sb,
      params.scope,
      constrainedIds,
    );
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
    ? await speciesIdsForQuery(sb, params.search.query, locale)
    : [];
  if (tierColumnsAvailable === null) {
    const probe = await sb.from("species_profiles").select("data_tier").limit(1);
    tierColumnsAvailable = !probe.error;
  }
  await probeExcludedColumn(sb);
  await probeMediaRefreshColumn(sb);
  if (params.search.coreOnly && enrichmentColumnsAvailable === null) {
    const probe = await sb.from("species_profiles").select("flavor_notes").limit(1);
    enrichmentColumnsAvailable = !probe.error;
  }
  if (mediaEmbedAvailable === null) {
    const probe = await sb
      .from("species")
      .select("id, species_media(id, license, attribution)")
      .limit(1);
    mediaEmbedAvailable = !probe.error;
  }
  const strictPhoto =
    Boolean(params.search.photoOnly) &&
    !params.search.photoOpen &&
    traitModeOf(params.search.traitMode) === "strict";
  const select = cardSelect(strictPhoto);
  const coverage = await getTraitCoverage(params.scope, sb);

  const makeBaseQuery = (opts?: {
    skipText?: boolean;
    ids?: string[];
    select?: string;
    count?: boolean;
  }) => {
    let query = opts?.count === false
      ? sb.from("species_profiles").select(opts?.select ?? select)
      : sb.from("species_profiles").select(opts?.select ?? select, { count: "exact" });
    query = applyScopeFilter(query, params.scope);
    query = applyPhotoFilter(query, strictPhoto);
    query = applyCurationFilter(query, params.search);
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
    return applyBookOrder(query);
  };

  const queryPresent = Boolean(params.search.query.trim());
  const needsNameMerge =
    (queryPresent && nameIds.length > 0) || nameIds.length > ID_IN_CHUNK;
  const needsIdChunks = Boolean(
    constrainedIds && constrainedIds.length > ID_IN_CHUNK,
  );

  if (needsNameMerge || needsIdChunks) {
    const byId = new Map<string, { species_id: string; scientific_name: string }>();
    const idChunks =
      constrainedIds && constrainedIds.length > ID_IN_CHUNK
        ? Array.from(
            { length: Math.ceil(constrainedIds.length / ID_IN_CHUNK) },
            (_, i) =>
              constrainedIds!.slice(i * ID_IN_CHUNK, (i + 1) * ID_IN_CHUNK),
          )
        : [constrainedIds];

    for (const ids of idChunks) {
      const textRows = await fetchAllRows<BookStreamRow>((from, to) =>
        asBookStreamRows(
          makeBaseQuery({
            ids: ids ?? undefined,
            select: BOOK_TAXONOMY_SELECT,
            count: false,
          }).range(from, to),
        ),
      );
      for (const row of textRows) {
        byId.set(row.species_id, {
          species_id: row.species_id,
          scientific_name: nestedScientificName(row.species),
        });
      }

      if (needsNameMerge) {
        for (let i = 0; i < nameIds.length; i += ID_IN_CHUNK) {
          const nameChunk = nameIds.slice(i, i + ID_IN_CHUNK);
          const allowed = ids
            ? nameChunk.filter((id) => ids.includes(id))
            : nameChunk;
          if (allowed.length === 0) continue;
          const nameRows = await fetchAllRows<BookStreamRow>((from, to) =>
            asBookStreamRows(
              makeBaseQuery({
                skipText: true,
                ids: allowed,
                select: BOOK_TAXONOMY_SELECT,
                count: false,
              }).range(from, to),
            ),
          );
          for (const row of nameRows) {
            byId.set(row.species_id, {
              species_id: row.species_id,
              scientific_name: nestedScientificName(row.species),
            });
          }
        }
      }
    }

    const rankById = new Map(nameIds.map((id, index) => [id, index]));
    const sorted = [...byId.values()].sort((a, b) => {
      if (queryPresent && nameIds.length > 0) {
        const rankA = rankById.get(a.species_id) ?? Number.MAX_SAFE_INTEGER;
        const rankB = rankById.get(b.species_id) ?? Number.MAX_SAFE_INTEGER;
        if (rankA !== rankB) return rankA - rankB;
      }
      return compareBookKeys(a.scientific_name, a.species_id, b.scientific_name, b.species_id);
    });
    const sliceIds = sorted.slice(offset, offset + pageSize).map((row) => row.species_id);
    const slice = await hydrateCardRows(sb, sliceIds, strictPhoto);
    const photos =
      mediaEmbedAvailable === false
        ? await speciesIdsWithPhoto(
            sb,
            slice.map((row) => row.species_id),
          )
        : null;
    const items = await decorateOverviewItems(
      sb,
      slice.map((row) =>
        toListItem(
          row,
          params.search,
          photos ? photos.has(row.species_id) : undefined,
        ),
      ),
      locale,
    );
    return {
      items,
      total: sorted.length,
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
    if (mediaEmbedAvailable !== false && isMissingMediaEmbed(error.message)) {
      mediaEmbedAvailable = false;
      return searchCatalog(params, sb);
    }
    throw new Error(`Katalogsuche fehlgeschlagen: ${error.message}`);
  }

  const rows = (data ?? []) as unknown as ProfileJoinRow[];
  const photos =
    mediaEmbedAvailable === false
      ? await speciesIdsWithPhoto(
          sb,
          rows.map((row) => row.species_id),
        )
      : null;
  const items = await decorateOverviewItems(
    sb,
    rows.map((row) =>
      toListItem(row, params.search, photos ? photos.has(row.species_id) : undefined),
    ),
    locale,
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

function streamSelect(photoJoin: boolean): string {
  const base = `species_id,
  species!inner (
    id,
    scientific_name,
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

const BOOK_TAXONOMY_SELECT = `species_id,
  species!inner (
    id,
    scientific_name,
    genera!inner (
      scientific_name,
      families!inner ( scientific_name )
    )
  )`;

const BOOK_SORT_SELECT = `species_id,
  tastes,
  usda_hardiness_zones,
  data_tier,
  species!inner (
    id,
    scientific_name,
    genera!inner (
      scientific_name,
      families!inner ( scientific_name )
    )
  )`;

const BOOK_SORT_SELECT_BASE = BOOK_SORT_SELECT.replace("  data_tier,\n", "");

const BOOK_PAGE_SELECT = `species_id,
  species!inner (
    id,
    scientific_name,
    species_media (
      id,
      media_type,
      url,
      caption,
      is_primary,
      is_cover,
      sort_order,
      license,
      attribution,
      needs_review
    ),
    genera!inner (
      scientific_name,
      families!inner ( scientific_name )
    )
  )`;

type BookStreamRow = {
  species_id: string;
  tastes?: string[] | null;
  usda_hardiness_zones?: number[] | null;
  data_tier?: number | null;
  species?:
    | BookStreamSpecies
    | BookStreamSpecies[]
    | null;
};

type BookStreamSpecies = {
  scientific_name?: string | null;
  vernacular_names?:
    | { name?: string | null; language_code?: string | null; is_preferred?: boolean | null }[]
    | null;
  species_media?: MediaJoinRow[] | MediaJoinRow | null;
  genera?:
    | {
        scientific_name?: string | null;
        families?:
          | { scientific_name?: string | null }
          | { scientific_name?: string | null }[]
          | null;
      }
    | {
        scientific_name?: string | null;
        families?:
          | { scientific_name?: string | null }
          | { scientific_name?: string | null }[]
          | null;
      }[]
    | null;
};

function asBookStreamRows(
  query: PromiseLike<unknown>,
): PromiseLike<{
  data: BookStreamRow[] | null;
  error: { message: string } | null;
}> {
  return query as PromiseLike<{
    data: BookStreamRow[] | null;
    error: { message: string } | null;
  }>;
}

function nestedSpecies(row: BookStreamRow): BookStreamSpecies | null {
  const species = row.species;
  if (!species) return null;
  return Array.isArray(species) ? (species[0] ?? null) : species;
}

function nestedGenusName(row: BookStreamRow): string {
  const species = nestedSpecies(row);
  const genera = species?.genera;
  const genus = Array.isArray(genera) ? genera[0] : genera;
  return genus?.scientific_name ?? "";
}

function nestedFamilyName(row: BookStreamRow): string {
  const species = nestedSpecies(row);
  const genera = species?.genera;
  const genus = Array.isArray(genera) ? genera[0] : genera;
  const families = genus?.families;
  const family = Array.isArray(families) ? families[0] : families;
  return family?.scientific_name ?? "";
}

function streamSortKey(
  row: BookStreamRow,
  language: string,
  photoIds: Set<string>,
  vernaculars: Map<string, string>,
): BookSortKey {
  const species = nestedSpecies(row);
  const scientificName = species?.scientific_name ?? "";
  const sample = getSamplePage(scientificName);
  const tastes = row.tastes?.length ? row.tastes : (sample?.profile.tastes ?? []);
  const usdaZones = row.usda_hardiness_zones?.length
    ? row.usda_hardiness_zones
    : (sample?.profile.usda_hardiness_zones ?? []);
  return {
    id: row.species_id,
    scientificName,
    genusName: nestedGenusName(row) || genusOfScientificName(scientificName),
    familyName: nestedFamilyName(row),
    vernacularName: vernaculars.get(row.species_id) || sample?.vernacularDe || "",
    tastes,
    usdaZones,
    hasPhoto: photoIds.has(row.species_id),
    dataTier: resolveDataTier(scientificName, row.data_tier),
  };
}

function sortStreamRows(
  rows: BookStreamRow[],
  sort: BookSortMode = DEFAULT_BOOK_SORT,
  language = DEFAULT_BOOK_LANGUAGE,
  photoIds: Set<string> = new Set(),
  vernaculars: Map<string, string> = new Map(),
): string[] {
  const byId = new Map<string, BookSortKey>();
  for (const row of rows) {
    byId.set(row.species_id, streamSortKey(row, language, photoIds, vernaculars));
  }
  return sortBookKeys([...byId.values()], sort);
}

function expandSortedBookIds(
  sortedIds: string[],
  genusById: Map<string, string>,
  sort: BookSortMode,
): string[] {
  if (!bookSortShowsGenusOutlook(sort)) return sortedIds;
  return insertGenusOutlookIds(sortedIds, genusById);
}

function outlookFromStreamMaps(
  genus: string,
  ids: string[],
  names: Map<string, string>,
  genera: Map<string, string>,
  families: Map<string, string>,
  language?: string,
): GenusOutlookPayload | undefined {
  const presentNames: string[] = [];
  let family: string | null = null;
  for (const id of ids) {
    if (isGenusOutlookId(id)) continue;
    const scientificName = names.get(id) ?? "";
    const rowGenus = genera.get(id) || genusOfScientificName(scientificName);
    if (rowGenus.toLowerCase() !== genus.toLowerCase()) continue;
    if (scientificName) presentNames.push(scientificName);
    if (!family) family = families.get(id) ?? null;
  }
  return buildGenusOutlook({ genus, presentNames, family, language }) ?? undefined;
}

function demoExpandedStream(
  items: SpeciesSteckbrief[],
  sort: BookSortMode,
): {
  ids: string[];
  names: Map<string, string>;
  genera: Map<string, string>;
  families: Map<string, string>;
  byId: Map<string, SpeciesSteckbrief>;
} {
  const names = new Map<string, string>();
  const genera = new Map<string, string>();
  const families = new Map<string, string>();
  const byId = new Map<string, SpeciesSteckbrief>();
  const sortedIds: string[] = [];
  for (const item of items) {
    sortedIds.push(item.species.id);
    byId.set(item.species.id, item);
    names.set(item.species.id, item.species.scientific_name);
    genera.set(item.species.id, item.genus.scientific_name);
    families.set(item.species.id, item.family.scientific_name);
  }
  return {
    ids: expandSortedBookIds(sortedIds, genera, sort),
    names,
    genera,
    families,
    byId,
  };
}

function bookPageFromOutlook(
  leafId: string,
  pageNumber: number,
  pageCount: number,
  language?: string,
): BookPageRef {
  const genus = genusFromOutlookId(leafId);
  return {
    speciesId: leafId,
    scientificName: genusOutlookTitle(genus, language),
    pageNumber,
    pageCount,
    hasPhoto: false,
    photoUrl: null,
    photoLicense: null,
    photoAttribution: null,
    kind: "genus-outlook",
    genus,
  };
}

function bookSortSelect(): string {
  return tierColumnsAvailable === false ? BOOK_SORT_SELECT_BASE : BOOK_SORT_SELECT;
}

const BOOK_STREAM_CACHE_MS = 60_000;
const bookStreamCache = new Map<
  string,
  {
    at: number;
    ids: string[];
    names: Map<string, string>;
    genera: Map<string, string>;
    families: Map<string, string>;
  }
>();

export function clearBookStreamCache() {
  bookStreamCache.clear();
}

function bookStreamCacheKey(params: CatalogSearchParams): string {
  return JSON.stringify({
    scope: params.scope,
    search: params.search,
    sort: bookSortOf(params),
    language: bookLanguageOf(params),
  });
}

type CatalogQueryHandle = {
  empty: boolean;
  needsMerge: boolean;
  constrainedIds?: string[];
  nameIds: string[];
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  makeBaseQuery: (opts?: {
    skipText?: boolean;
    ids?: string[];
    ascending?: boolean;
  }) => any;
};

async function openCatalogQuery(
  sb: SupabaseClient,
  params: CatalogSearchParams,
  select: string,
  countHead = false,
): Promise<CatalogQueryHandle> {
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
  if (params.search.photoOpen) {
    constrainedIds = await speciesIdsWithoutPhoto(sb, params.scope, constrainedIds);
  } else if (params.search.fruitLikely) {
    constrainedIds = await speciesIdsWithLikelyFruitPhoto(
      sb,
      params.scope,
      constrainedIds,
    );
  } else if (
    params.search.coreOnly ||
    (params.search.photoOnly &&
      traitModeOf(params.search.traitMode) === "strict")
  ) {
    constrainedIds = await speciesIdsWithPhotoInScope(
      sb,
      params.scope,
      constrainedIds,
    );
  }
  if (constrainedIds && constrainedIds.length === 0) {
    return {
      empty: true,
      needsMerge: false,
      constrainedIds,
      nameIds: [],
      makeBaseQuery: () => sb.from("species_profiles").select(select),
    };
  }

  const queryNeedle = foldName(params.search.query);
  const nameIds =
    queryNeedle.length >= 2
      ? await speciesIdsForQuery(sb, params.search.query, bookLanguageOf(params))
      : [];
  if (queryNeedle.length >= 2) {
    if (nameIds.length === 0) {
      return {
        empty: true,
        needsMerge: false,
        constrainedIds: [],
        nameIds: [],
        makeBaseQuery: () => sb.from("species_profiles").select(select),
      };
    }
    constrainedIds = intersectSpeciesIds(constrainedIds, nameIds) ?? nameIds;
    if (constrainedIds.length === 0) {
      return {
        empty: true,
        needsMerge: false,
        constrainedIds,
        nameIds,
        makeBaseQuery: () => sb.from("species_profiles").select(select),
      };
    }
  }
  if (tierColumnsAvailable === null) {
    const probe = await sb.from("species_profiles").select("data_tier").limit(1);
    tierColumnsAvailable = !probe.error;
  }
  await probeExcludedColumn(sb);
  await probeMediaRefreshColumn(sb);
  if (params.search.coreOnly && enrichmentColumnsAvailable === null) {
    const probe = await sb.from("species_profiles").select("flavor_notes").limit(1);
    enrichmentColumnsAvailable = !probe.error;
  }
  const strictPhoto =
    Boolean(params.search.photoOnly) &&
    !params.search.photoOpen &&
    traitModeOf(params.search.traitMode) === "strict";

  const makeBaseQuery = (opts?: {
    skipText?: boolean;
    ids?: string[];
    ascending?: boolean;
  }) => {
    let query = countHead
      ? sb.from("species_profiles").select(select, { count: "exact", head: true })
      : sb.from("species_profiles").select(select);
    query = applyScopeFilter(query, params.scope);
    query = applyPhotoFilter(query, strictPhoto);
    query = applyCurationFilter(query, params.search);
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
    query = applySearchFilters(
      query,
      { ...params.search, query: "" },
      [],
    );
    query = applySpeciesIdFilter(query, opts?.ids ?? constrainedIds);
    return applyBookOrder(query, opts?.ascending !== false);
  };

  return {
    empty: false,
    needsMerge: Boolean(constrainedIds && constrainedIds.length > ID_IN_CHUNK),
    constrainedIds,
    nameIds: [],
    makeBaseQuery,
  };
}

async function plateForSpecies(
  sb: SupabaseClient | null,
  speciesId: string,
): Promise<ReturnType<typeof plateFields>> {
  if (!sb) {
    const demo = getSteckbriefById(speciesId);
    return demo ? plateFields(demo.media) : plateFields([]);
  }
  const full = await sb
    .from("species_media")
    .select(
      "id, species_id, media_type, url, caption, alt_text, is_primary, is_cover, license, attribution, needs_review",
    )
    .eq("species_id", speciesId);
  const rows = !full.error
    ? full.data
    : (
        await sb
          .from("species_media")
          .select("id, species_id, media_type, url, caption, is_primary, license, attribution")
          .eq("species_id", speciesId)
      ).data;
  const media: SpeciesMedia[] = await attachMediaAudit(
    sb,
    (rows ?? []).map((item) => ({
      id: item.id as string,
      species_id: speciesId,
      media_type: (item.media_type as string) ?? "image",
      url: (item.url as string) ?? "",
      caption: (item.caption as string | null) ?? null,
      alt_text: (item as { alt_text?: string | null }).alt_text ?? null,
      is_primary: Boolean(item.is_primary),
      is_cover: Boolean((item as { is_cover?: boolean | null }).is_cover),
      license: (item.license as string | null) ?? null,
      attribution: (item.attribution as string | null) ?? null,
      needs_review: (item as { needs_review?: boolean | null }).needs_review ?? undefined,
    })),
  );
  return plateFields(media);
}

function bookPageCount(streamLength: number): number {
  return Math.max(streamLength + 1, 1);
}

function bookCoverPageRef(pageCount: number): BookPageRef {
  return {
    speciesId: BOOK_COVER_ID,
    scientificName: "Fruitimap",
    pageNumber: 1,
    pageCount,
    hasPhoto: true,
    photoUrl: "/Bilder/Fruitimap-Buchcover.jpeg",
    photoFullUrl: "/Bilder/Fruitimap-Buchcover.jpeg",
    photoLicense: null,
    photoAttribution: null,
    kind: "cover",
  };
}

function bookPageFromPlate(
  speciesId: string,
  scientificName: string,
  pageNumber: number,
  pageCount: number,
  plate: ReturnType<typeof plateFields>,
): BookPageRef {
  return {
    speciesId,
    scientificName,
    pageNumber,
    pageCount,
    hasPhoto: plate.hasPhoto,
    photoUrl: fruitMediaDisplayUrl(plate.photoUrl, "medium"),
    photoFullUrl: plate.photoUrl,
    photoLicense: plate.photoLicense,
    photoAttribution: plate.photoAttribution,
    photoNeedsReview: plate.photoNeedsReview,
    kind: "species",
  };
}

export async function listBookStreamIds(
  params: CatalogSearchParams,
  client?: SupabaseClient | null,
): Promise<BookStreamResult> {
  const sb = client ?? getSupabaseServerClient();

  if (!sb) {
    const sort = bookSortOf(params);
    const language = bookLanguageOf(params);
    const scoped = sortDemoBook(
      listSteckbriefe().filter((i) => matchesDemoScope(i, params.scope)),
      sort,
      language,
    );
    const filtered = sortDemoBook(
      applyDemoFilters(scoped, params.search),
      sort,
      language,
    );
    const ids = demoExpandedStream(filtered, sort).ids;
    return {
      ids,
      total: ids.length,
      scope: params.scope,
      source: "demo",
      coverage: await getTraitCoverage(params.scope, null),
    };
  }

  const cacheKey = bookStreamCacheKey(params);
  const cached = bookStreamCache.get(cacheKey);
  if (cached && Date.now() - cached.at < BOOK_STREAM_CACHE_MS) {
    return {
      ids: cached.ids,
      total: cached.ids.length,
      scope: params.scope,
      source: "supabase",
      coverage: await getTraitCoverage(params.scope, sb),
    };
  }

  if (tierColumnsAvailable === null) {
    const probe = await sb.from("species_profiles").select("data_tier").limit(1);
    tierColumnsAvailable = !probe.error;
  }

  let handle = await openCatalogQuery(sb, params, bookSortSelect());
  if (handle.empty) {
    return {
      ids: [],
      total: 0,
      scope: params.scope,
      source: "supabase",
    };
  }
  const coverage = await getTraitCoverage(params.scope, sb);
  let { makeBaseQuery, needsMerge, constrainedIds, nameIds } = handle;

  const collected: BookStreamRow[] = [];
  if (needsMerge) {
    const idChunks =
      constrainedIds && constrainedIds.length > ID_IN_CHUNK
        ? Array.from(
            { length: Math.ceil(constrainedIds.length / ID_IN_CHUNK) },
            (_, i) =>
              constrainedIds!.slice(i * ID_IN_CHUNK, (i + 1) * ID_IN_CHUNK),
          )
        : [constrainedIds];

    for (const ids of idChunks) {
      const textRows = await fetchAllRows<BookStreamRow>((from, to) =>
        asBookStreamRows(makeBaseQuery({ ids: ids ?? undefined }).range(from, to)),
      );
      collected.push(...textRows);

      if (nameIds.length > ID_IN_CHUNK) {
        for (let i = 0; i < nameIds.length; i += ID_IN_CHUNK) {
          const nameChunk = nameIds.slice(i, i + ID_IN_CHUNK);
          const allowed = ids
            ? nameChunk.filter((id) => ids.includes(id))
            : nameChunk;
          if (allowed.length === 0) continue;
          const nameRows = await fetchAllRows<BookStreamRow>((from, to) =>
            asBookStreamRows(
              makeBaseQuery({ skipText: true, ids: allowed }).range(from, to),
            ),
          );
          collected.push(...nameRows);
        }
      }
    }
  } else {
    const rows = await fetchAllRows<BookStreamRow>((from, to) =>
      asBookStreamRows(makeBaseQuery().range(from, to)),
    );
    collected.push(...rows);
  }

  const sort = bookSortOf(params);
  const language = bookLanguageOf(params);
  const [photoIds, vernaculars] = await Promise.all([
    allPhotoSpeciesIds(sb),
    sort === "vernacular"
      ? vernacularIndexForLocale(sb, language)
      : Promise.resolve(new Map<string, string>()),
  ]);
  const sortedIds = sortStreamRows(collected, sort, language, photoIds, vernaculars);
  const names = new Map<string, string>();
  const genera = new Map<string, string>();
  const families = new Map<string, string>();
  for (const row of collected) {
    const scientificName = nestedScientificName(row.species);
    names.set(row.species_id, scientificName);
    genera.set(
      row.species_id,
      nestedGenusName(row) || genusOfScientificName(scientificName),
    );
    families.set(row.species_id, nestedFamilyName(row));
  }
  const ids = expandSortedBookIds(sortedIds, genera, sort);
  bookStreamCache.set(cacheKey, { at: Date.now(), ids, names, genera, families });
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
  const pages = activeBookPages(ids);
  const index = pages.indexOf(speciesId);
  if (index < 0) {
    return {
      pageNumber: 0,
      pageCount: pages.length,
      prevId: BOOK_COVER_ID,
      nextId: ids[0] ?? null,
    };
  }
  return {
    pageNumber: index + 1,
    pageCount: Math.max(pages.length, 1),
    prevId: index > 0 ? pages[index - 1] : null,
    nextId: index < pages.length - 1 ? pages[index + 1] : null,
  };
}

export async function getSteckbriefLive(
  speciesId: string,
  client?: SupabaseClient | null,
  locale: string = DEFAULT_BOOK_LANGUAGE,
): Promise<SteckbriefResult> {
  const language = parseBookLanguage(locale);
  const sb = client ?? getSupabaseServerClient();
  if (!sb) {
    const demo = steckbriefFromDemo(speciesId);
    return {
      data: demo ? applySamplePageOverlay(demo, language) : demo,
      source: "demo",
    };
  }

  if (tierColumnsAvailable === null) {
    const probe = await sb.from("species_profiles").select("data_tier").limit(1);
    tierColumnsAvailable = !probe.error;
  }
  if (enrichmentColumnsAvailable === null) {
    const probe = await sb.from("species_profiles").select("fresh_rating").limit(1);
    enrichmentColumnsAvailable = !probe.error;
  }
  if (cultureColumnsAvailable === null) {
    const probe = await sb.from("species_profiles").select("pairings_notes").limit(1);
    cultureColumnsAvailable = !probe.error;
  }
  await probeMediaRefreshColumn(sb);
  await probeExcludedColumn(sb);
  const { data: profileRow, error } = await sb
    .from("species_profiles")
    .select(profileSelect(false))
    .eq("species_id", speciesId)
    .maybeSingle();

  if (error) {
    if (tierColumnsAvailable !== false && isMissingTierColumn(error.message)) {
      tierColumnsAvailable = false;
      return getSteckbriefLive(speciesId, sb, language);
    }
    if (cultureColumnsAvailable !== false && isMissingCultureColumn(error.message)) {
      cultureColumnsAvailable = false;
      return getSteckbriefLive(speciesId, sb, language);
    }
    if (mediaEmbedAvailable !== false && isMissingMediaEmbed(error.message)) {
      mediaEmbedAvailable = false;
      return getSteckbriefLive(speciesId, sb, language);
    }
    if (mediaRefreshColumnAvailable !== false && /needs_media_refresh/i.test(error.message)) {
      mediaRefreshColumnAvailable = false;
      return getSteckbriefLive(speciesId, sb, language);
    }
    if (excludedColumnAvailable !== false && /\bexcluded\b/i.test(error.message)) {
      excludedColumnAvailable = false;
      return getSteckbriefLive(speciesId, sb, language);
    }
    throw new Error(`Steckbrief-Laden fehlgeschlagen: ${error.message}`);
  }
  if (!profileRow) {
    const demo = steckbriefFromDemo(speciesId);
    return {
      data: demo ? applySamplePageOverlay(demo, language) : demo,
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
        "id, species_id, media_type, url, caption, alt_text, is_primary, is_cover, sort_order, source, source_name, external_id, license, attribution, taxon_id, needs_review",
      )
      .eq("species_id", speciesId)
      .order("sort_order", { ascending: true })
      .then(async (res) => {
        if (!res.error) return res;
        const credited = await sb
          .from("species_media")
          .select(
            "id, species_id, media_type, url, caption, alt_text, is_primary, is_cover, sort_order, source_name, license, attribution, needs_review",
          )
          .eq("species_id", speciesId)
          .order("sort_order", { ascending: true });
        if (!credited.error) return credited;
        const provenance = await sb
          .from("species_media")
          .select(
            "id, species_id, media_type, url, caption, is_primary, sort_order, source_name, license, attribution",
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

  type EnrichmentRow = {
    fresh_rating?: number | null;
    processed_rating?: number | null;
    best_use?: string | null;
    prep_tip?: string | null;
    flavor_notes?: string | null;
    pairings_notes?: string | null;
    pollination_notes?: string | null;
    care_notes?: string | null;
    years_to_fruit?: number | null;
    self_fertile?: boolean | null;
  };
  let enrichment: EnrichmentRow | null = null;
  if (enrichmentColumnsAvailable || cultureColumnsAvailable) {
    const extraFields = [
      enrichmentColumnsAvailable
        ? "fresh_rating, processed_rating, best_use, prep_tip, flavor_notes"
        : "",
      cultureColumnsAvailable
        ? "pairings_notes, pollination_notes, care_notes, years_to_fruit, self_fertile"
        : "",
    ]
      .filter(Boolean)
      .join(", ");
    const extra = await sb
      .from("species_profiles")
      .select(extraFields)
      .eq("species_id", speciesId)
      .maybeSingle();
    if (extra.error) {
      if (enrichmentColumnsAvailable) enrichmentColumnsAvailable = false;
      if (cultureColumnsAvailable && isMissingCultureColumn(extra.error.message)) {
        cultureColumnsAvailable = false;
      }
    } else enrichment = extra.data as EnrichmentRow;
  }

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

  const media = await attachMediaAudit(
    sb,
    (mediaRes.data ?? []).map((raw) => {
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
        alt_text: (m as { alt_text?: string | null }).alt_text ?? null,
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
  );

  const data: SpeciesSteckbrief = {
    species: {
      id: sp.id,
      genus_id: sp.genus_id ?? "",
      scientific_name: sp.scientific_name,
      authorship: sp.authorship ?? null,
      rank: sp.rank ?? "species",
      is_accepted: sp.is_accepted ?? true,
      description: sp.description ?? null,
    },
    family: {
      id: family.id ?? "",
      scientific_name: family.scientific_name,
      name_de: family.name_de ?? null,
      name_en: family.name_en ?? null,
    },
    genus: {
      id: genus.id ?? "",
      family_id: genus.family_id ?? "",
      scientific_name: genus.scientific_name,
      name_de: genus.name_de ?? null,
    },
    vernacular_names: (vernRes.data ?? [])
      .filter((n) => keepVernacularForFallback(n.language_code as string | null, language))
      .map((n) => ({
        id: n.id as string,
        species_id: n.species_id as string,
        name: n.name as string,
        language_code: (n.language_code as string) ?? language,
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
      where_to_find: row.where_to_find ?? null,
      distribution: row.distribution ?? null,
      usda_hardiness_zones: row.usda_hardiness_zones ?? [],
      growth_forms: (row.growth_forms ?? []) as GrowthForm[],
      colors: row.colors ?? [],
      size_label: row.size_label ?? null,
      fruit_size_cm_min: row.fruit_size_cm_min ?? null,
      fruit_size_cm_max: row.fruit_size_cm_max ?? null,
      plant_height_m_min: row.plant_height_m_min ?? null,
      plant_height_m_max: row.plant_height_m_max ?? null,
      tastes: row.tastes ?? [],
      uses: row.uses ?? [],
      used_parts: row.used_parts ?? [],
      shelf_life_days_min: row.shelf_life_days_min,
      shelf_life_days_max: row.shelf_life_days_max,
      storage_notes: row.storage_notes ?? null,
      seed_count_min: row.seed_count_min ?? null,
      seed_count_max: row.seed_count_max ?? null,
      seed_count_notes: row.seed_count_notes ?? null,
      rarity: row.rarity ?? null,
      unique_feature: row.unique_feature ?? null,
      related_species_ids: row.related_species_ids ?? [],
      years_to_fruit: row.years_to_fruit ?? enrichment?.years_to_fruit ?? null,
      self_fertile: row.self_fertile ?? enrichment?.self_fertile ?? null,
      fresh_rating: enrichment?.fresh_rating ?? null,
      processed_rating: enrichment?.processed_rating ?? null,
      best_use: enrichment?.best_use ?? null,
      prep_tip: enrichment?.prep_tip ?? null,
      flavor_notes: enrichment?.flavor_notes ?? null,
      pairings_notes: row.pairings_notes ?? enrichment?.pairings_notes ?? null,
      pollination_notes: row.pollination_notes ?? enrichment?.pollination_notes ?? null,
      care_notes: row.care_notes ?? enrichment?.care_notes ?? null,
      data_tier: resolveDataTier(sp.scientific_name, row.data_tier),
      needs_media_refresh: Boolean(row.needs_media_refresh),
      excluded: Boolean(row.excluded),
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
    media,
    related: await visibleRelatedSpecies(
      sb,
      (relatedRes.data ?? []).map((r) => ({
        id: r.id,
        scientific_name: r.scientific_name,
      })),
    ),
  };

  if (language !== "de") {
    const translated = await loadCurrentProfileTranslation(sb, speciesId, language, {
      best_use: data.profile.best_use ?? undefined,
      prep_tip: data.profile.prep_tip ?? undefined,
      flavor_notes: data.profile.flavor_notes ?? undefined,
      pairings_notes: data.profile.pairings_notes ?? undefined,
      pollination_notes: data.profile.pollination_notes ?? undefined,
      care_notes: data.profile.care_notes ?? undefined,
    });
    if (translated) {
      data.profile.best_use = translated.best_use;
      data.profile.prep_tip = translated.prep_tip;
      data.profile.flavor_notes = translated.flavor_notes;
      data.profile.pairings_notes = translated.pairings_notes;
      data.profile.pollination_notes = translated.pollination_notes;
      data.profile.care_notes = translated.care_notes;
    }
  }

  return { data: applySamplePageOverlay(data, language), source: "supabase" };
}

function streamParamsFromLeaf(
  fruitLeaf: boolean,
  stream?: CatalogSearchParams,
): CatalogSearchParams {
  const fallback: CatalogSearchParams = {
    scope: fruitLeaf ? "fruits" : "all",
    search: emptySearchState(),
  };
  if (!stream) return fallback;
  return {
    ...fallback,
    ...stream,
    scope: stream.scope ?? fallback.scope,
    search: { ...(stream.search ?? fallback.search), hideExcluded: true },
    language: stream.language ?? stream.locale ?? fallback.language,
    locale: stream.locale ?? stream.language ?? fallback.locale,
  };
}

export async function getBookLeafMetaForSearch(
  speciesId: string,
  params: CatalogSearchParams,
  client?: SupabaseClient | null,
): Promise<BookLeafMetaResult> {
  const sb = client ?? getSupabaseServerClient();

  if (!sb) {
    const sort = bookSortOf(params);
    const language = bookLanguageOf(params);
    const scoped = sortDemoBook(
      listSteckbriefe().filter((item) => matchesDemoScope(item, params.scope)),
      sort,
      language,
    );
    const filtered = sortDemoBook(
      applyDemoFilters(scoped, params.search),
      sort,
      language,
    );
    const stream = demoExpandedStream(filtered, sort);
    const outlook = isGenusOutlookId(speciesId)
      ? outlookFromStreamMaps(
          genusFromOutlookId(speciesId),
          stream.ids,
          stream.names,
          stream.genera,
          stream.families,
          language,
        )
      : undefined;
    return {
      ...bookMetaFromStream(stream.ids, speciesId),
      source: "demo",
      coverage: await getTraitCoverage(params.scope, null),
      outlook,
    };
  }

  const listed = await listBookStreamIds(params, sb);
  if (listed.ids.length === 0) {
    return {
      pageNumber: 0,
      pageCount: 0,
      prevId: null,
      nextId: null,
      source: "supabase",
      coverage: listed.coverage,
    };
  }
  const cached = bookStreamCache.get(bookStreamCacheKey(params));
  const outlook =
    isGenusOutlookId(speciesId) && cached
      ? outlookFromStreamMaps(
          genusFromOutlookId(speciesId),
          listed.ids,
          cached.names,
          cached.genera,
          cached.families,
          bookLanguageOf(params),
        )
      : undefined;
  return {
    ...bookMetaFromStream(listed.ids, speciesId),
    source: "supabase",
    coverage: listed.coverage,
    outlook,
  };
}

export async function getBookLeafMeta(
  speciesId: string,
  usedParts: string[] | null | undefined,
  client?: SupabaseClient | null,
  stream?: CatalogSearchParams,
): Promise<BookLeafMeta> {
  const fruitLeaf = hasFruitParts(usedParts);
  const result = await getBookLeafMetaForSearch(
    speciesId,
    {
      ...streamParamsFromLeaf(fruitLeaf, stream),
      scope: fruitLeaf ? "fruits" : "all",
    },
    client,
  );
  return {
    pageNumber: result.pageNumber,
    pageCount: Math.max(result.pageCount, 1),
    prevId: result.prevId,
    nextId: result.nextId,
  };
}

export async function getBookPageByNumber(
  pageNumber: number,
  fruitLeaf = true,
  client?: SupabaseClient | null,
  stream?: CatalogSearchParams,
): Promise<BookPageRef | null> {
  const page = Math.max(1, Math.floor(pageNumber));
  const params = streamParamsFromLeaf(fruitLeaf, stream);
  const sb = client ?? getSupabaseServerClient();

  if (!sb) {
    const sort = bookSortOf(params);
    const language = bookLanguageOf(params);
    const scoped = sortDemoBook(
      listSteckbriefe().filter((item) => matchesDemoScope(item, params.scope)),
      sort,
      language,
    );
    const filtered = sortDemoBook(
      applyDemoFilters(scoped, params.search),
      sort,
      language,
    );
    const stream = demoExpandedStream(filtered, sort);
    const pageCount = bookPageCount(stream.ids.length);
    if (page === 1) return bookCoverPageRef(pageCount);
    const leafId = stream.ids[page - 2];
    if (!leafId) return null;
    if (isGenusOutlookId(leafId)) {
      return bookPageFromOutlook(leafId, page, pageCount, language);
    }
    const item = stream.byId.get(leafId);
    if (!item) return null;
    return bookPageFromPlate(
      item.species.id,
      item.species.scientific_name,
      page,
      pageCount,
      plateFields(item.media),
    );
  }

  const listed = await listBookStreamIds(params, sb);
  const pageCount = bookPageCount(listed.ids.length);
  if (page === 1) return bookCoverPageRef(pageCount);
  const speciesId = listed.ids[page - 2];
  if (!speciesId) return null;
  if (isGenusOutlookId(speciesId)) {
    return bookPageFromOutlook(
      speciesId,
      page,
      pageCount,
      bookLanguageOf(params),
    );
  }
  const cachedName = bookStreamCache.get(bookStreamCacheKey(params))?.names.get(speciesId);
  const plate = await plateForSpecies(sb, speciesId);
  let scientificName = cachedName ?? "";
  if (!scientificName) {
    const nameRes = await sb
      .from("species")
      .select("scientific_name")
      .eq("id", speciesId)
      .maybeSingle();
    scientificName = (nameRes.data?.scientific_name as string | undefined) ?? "Art";
  }
  return bookPageFromPlate(
    speciesId,
    scientificName,
    page,
    pageCount,
    plate,
  );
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

  let speciesIds = params.speciesId
    ? [params.speciesId]
    : catalog.items.map((i) => i.id);

  if (speciesIds.length === 0) {
    return { spots: [], total: 0, scope: params.scope, source: catalog.source };
  }

  const byId = new Map(catalog.items.map((i) => [i.id, i]));
  const sb = client ?? getSupabaseServerClient();

  if (sb) {
    const available = await probeExcludedColumn(sb);
    if (available) {
      const { data } = await sb
        .from("species_profiles")
        .select("species_id")
        .in("species_id", speciesIds)
        .eq("excluded", false);
      const visible = new Set((data ?? []).map((row) => row.species_id as string));
      speciesIds = speciesIds.filter((id) => visible.has(id));
    }
    if (speciesIds.length === 0) {
      return { spots: [], total: 0, scope: params.scope, source: catalog.source };
    }
  }

  if (!sb) {
    const demoSpots: CatalogSpot[] = [];
    for (const id of speciesIds) {
      const item = getSteckbriefById(id);
      if (!item) continue;
      if (item.profile.excluded) continue;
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
  locale: string = DEFAULT_BOOK_LANGUAGE,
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
      locale,
      language: locale,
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
      vernacularName: item.vernacularName ?? undefined,
      confidence,
      reason,
      pro: idx >= 3,
    };
  });
}

/** Übersichtsabfrage für Buchkarten: nur die aktive Sprache, paginiert. */
export async function queryBookOverview(
  params: CatalogSearchParams & { locale?: string },
  client?: SupabaseClient | null,
): Promise<CatalogSearchResult> {
  return searchCatalog(
    {
      ...params,
      locale: parseBookLanguage(params.locale ?? params.language),
      language: parseBookLanguage(params.locale ?? params.language),
    },
    client,
  );
}

/** Detailabruf für Steckbrief und Frucht-Modal. */
export async function querySpeciesDetail(
  speciesId: string,
  locale: string = DEFAULT_BOOK_LANGUAGE,
  client?: SupabaseClient | null,
): Promise<SteckbriefResult> {
  return getSteckbriefLive(speciesId, client, parseBookLanguage(locale));
}
