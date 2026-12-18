import type { SupabaseClient } from "@supabase/supabase-js";
import type { SearchState } from "@/lib/filters";
import { colorFilterTokens, colorsMatchFilter } from "@/lib/fruit-colors";
import {
  getSteckbriefById,
  listSteckbriefe,
  type GrowthForm,
  type RarityLevel,
  type SpeciesSteckbrief,
} from "@/lib/species";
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
  CatalogSpotResult,
  ScopeCounts,
  SpeciesListItem,
  SteckbriefResult,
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
    if (Array.isArray(f.taste) && f.taste.length > 0) {
      if (!f.taste.some((t) => item.profile.tastes.includes(t))) return false;
    }
    if (Array.isArray(f.usda_zones) && f.usda_zones.length > 0) {
      const zones = f.usda_zones.map(Number);
      if (!zones.some((z) => item.profile.usda_hardiness_zones.includes(z))) return false;
    }
    if (typeof f.rarity === "string" && f.rarity) {
      if (item.profile.rarity !== f.rarity) return false;
    }
  if (typeof f.color === "string" && f.color) {
    if (!colorsMatchFilter(item.profile.colors, f.color)) return false;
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
      const hit = item.regions.some((r) =>
        (r.region?.name ?? "").toLowerCase().includes(needle),
      );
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

function toListItem(row: ProfileJoinRow): SpeciesListItem {
  const sp = row.species;
  const genus = sp.genera;
  const family = genus.families;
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
    colors: row.colors ?? [],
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

function applySearchFilters(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  query: any,
  search: SearchState,
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
): any {
  const q = search.query.trim();
  const f = search.filters;
  let next = query;

  if (q) {
    const safe = q.replace(/[%_,.()]/g, " ").trim();
    if (safe) {
      const pattern = `%${safe}%`;
      next = next.or(
        `search_document.ilike.${pattern},species.scientific_name.ilike.${pattern}`,
      );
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
  if (typeof f.color === "string" && f.color) {
    // Aliase (rot/red/…) — overlaps trifft jeden Token im colors-Array
    const tokens = colorFilterTokens(f.color);
    if (tokens.length === 1) {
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
    next = next.overlaps("tastes", f.taste);
  }
  if (Array.isArray(f.usda_zones) && f.usda_zones.length > 0) {
    next = next.overlaps(
      "usda_hardiness_zones",
      f.usda_zones.map((z) => Number(z)),
    );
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
    return {
      items: slice.map((item) => ({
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
      })),
      total: filtered.length,
      page,
      pageSize,
      scope: params.scope,
      source: "demo",
    };
  }

  let query = sb
    .from("species_profiles")
    .select(PROFILE_SELECT, { count: "exact" });

  query = applyScopeFilter(query, params.scope);
  query = applySearchFilters(query, params.search);
  query = query
    .order("species_id", { ascending: true })
    .range(offset, offset + pageSize - 1);

  const { data, error, count } = await query;
  if (error) {
    throw new Error(`Katalogsuche fehlgeschlagen: ${error.message}`);
  }

  const rows = (data ?? []) as unknown as ProfileJoinRow[];
  return {
    items: rows.map(toListItem),
    total: count ?? rows.length,
    page,
    pageSize,
    scope: params.scope,
    source: "supabase",
  };
}

export async function getSteckbriefLive(
  speciesId: string,
  client?: SupabaseClient | null,
): Promise<SteckbriefResult> {
  const sb = client ?? getSupabaseServerClient();
  if (!sb) {
    return { data: steckbriefFromDemo(speciesId), source: "demo" };
  }

  const { data: profileRow, error } = await sb
    .from("species_profiles")
    .select(PROFILE_SELECT)
    .eq("species_id", speciesId)
    .maybeSingle();

  if (error) {
    throw new Error(`Steckbrief-Laden fehlgeschlagen: ${error.message}`);
  }
  if (!profileRow) {
    const demo = steckbriefFromDemo(speciesId);
    return { data: demo, source: demo ? "demo" : "supabase" };
  }

  const row = profileRow as unknown as ProfileJoinRow;
  const sp = row.species;
  const genus = sp.genera;
  const family = genus.families;

  const [synRes, regRes, relatedRes] = await Promise.all([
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
    vernacular_names: [],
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
    },
    regions,
    media: [],
    related: (relatedRes.data ?? []).map((r) => ({
      id: r.id,
      scientific_name: r.scientific_name,
    })),
  };

  return { data, source: "supabase" };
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
