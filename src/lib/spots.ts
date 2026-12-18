/**
 * Spot-Modell (FloraSpotter-Logik):
 * - Spot = georeferenzierter Fund / Beobachtung
 * - Cluster von Spots
 * - Filter über species_profiles / Taxonomie / Regionen
 */

import { colorsMatchFilter } from "@/lib/fruit-colors";
import type { SearchState } from "@/lib/filters";
import { getSteckbriefById, listSteckbriefe } from "@/lib/species";

export type SpotVisibility = "private" | "public";

export type SpotCoords = {
  lat: number;
  lng: number;
};

export type FruitSpot = {
  id: string;
  speciesId: string | null;
  speciesName: string;
  label: string;
  coords: SpotCoords;
  visibility: SpotVisibility;
  observedAt: string;
  notes?: string;
  mediaUrl?: string;
  /** Grobe Region für Kontinent-/Länder-Filter (Demo) */
  continent?: string;
  country?: string;
};

export type SpotCluster = {
  id: string;
  coords: SpotCoords;
  count: number;
  spotIds: string[];
};

export const DEMO_SPOTS: FruitSpot[] = [
  {
    id: "spot-1",
    speciesId: "sp-malus-domestica",
    speciesName: "Malus domestica",
    label: "Kulturapfel — Streuobst",
    coords: { lat: 48.14, lng: 11.58 },
    visibility: "public",
    observedAt: "2026-09-12",
    notes: "Reife Exemplare am Wegesrand",
    continent: "europe",
    country: "Deutschland",
  },
  {
    id: "spot-2",
    speciesId: "sp-ficus-carica",
    speciesName: "Ficus carica",
    label: "Echte Feige — Hauswand",
    coords: { lat: 47.37, lng: 8.54 },
    visibility: "public",
    observedAt: "2026-08-03",
    continent: "europe",
    country: "Schweiz",
  },
  {
    id: "spot-3",
    speciesId: "sp-pyrus-communis",
    speciesName: "Pyrus communis",
    label: "Kulturbirne — Obstgarten",
    coords: { lat: 48.21, lng: 16.37 },
    visibility: "public",
    observedAt: "2026-09-20",
    notes: "Butterweich, aromatisch",
    continent: "europe",
    country: "Österreich",
  },
  {
    id: "spot-4",
    speciesId: "sp-ficus-carica",
    speciesName: "Ficus carica",
    label: "Feige — privater Garten",
    coords: { lat: 41.9, lng: 12.5 },
    visibility: "private",
    observedAt: "2026-10-01",
    notes: "Privater Gartenfund",
    continent: "europe",
    country: "Italien",
  },
  {
    id: "spot-5",
    speciesId: "sp-malus-domestica",
    speciesName: "Malus domestica",
    label: "Apfel — nahe Spot 1",
    coords: { lat: 48.15, lng: 11.6 },
    visibility: "public",
    observedAt: "2026-09-14",
    continent: "europe",
    country: "Deutschland",
  },
];

export function clusterSpots(spots: FruitSpot[], precision = 1): SpotCluster[] {
  const buckets = new Map<string, FruitSpot[]>();
  for (const spot of spots) {
    const key = `${spot.coords.lat.toFixed(precision)}:${spot.coords.lng.toFixed(precision)}`;
    const list = buckets.get(key) ?? [];
    list.push(spot);
    buckets.set(key, list);
  }
  return Array.from(buckets.entries()).map(([key, list], index) => {
    const lat =
      list.reduce((sum, s) => sum + s.coords.lat, 0) / Math.max(list.length, 1);
    const lng =
      list.reduce((sum, s) => sum + s.coords.lng, 0) / Math.max(list.length, 1);
    return {
      id: `cluster-${index}-${key}`,
      coords: { lat, lng },
      count: list.length,
      spotIds: list.map((s) => s.id),
    };
  });
}

export function filterSpots(spots: FruitSpot[], search: SearchState): FruitSpot[] {
  const q = search.query.trim().toLowerCase();
  const f = search.filters;

  return spots.filter((spot) => {
    const steckbrief = spot.speciesId ? getSteckbriefById(spot.speciesId) : undefined;

    if (q) {
      const hay = [
        spot.label,
        spot.speciesName,
        spot.notes,
        spot.country,
        steckbrief?.family.scientific_name,
        steckbrief?.genus.scientific_name,
        ...(steckbrief?.vernacular_names.map((n) => n.name) ?? []),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }

    if (typeof f.family === "string" && f.family) {
      if (
        !steckbrief?.family.scientific_name
          .toLowerCase()
          .includes(f.family.toLowerCase())
      ) {
        return false;
      }
    }
    if (typeof f.genus === "string" && f.genus) {
      if (
        !steckbrief?.genus.scientific_name.toLowerCase().includes(f.genus.toLowerCase())
      ) {
        return false;
      }
    }
    if (typeof f.related === "string" && f.related) {
      const needle = f.related.toLowerCase();
      const hit = steckbrief?.related.some((r) =>
        r.scientific_name.toLowerCase().includes(needle),
      );
      if (!hit) return false;
    }
    if (typeof f.continent === "string" && f.continent) {
      if ((spot.continent ?? "") !== f.continent) return false;
    }
    if (typeof f.countries === "string" && f.countries) {
      if (!(spot.country ?? "").toLowerCase().includes(f.countries.toLowerCase())) {
        return false;
      }
    }
    if (typeof f.where_to_find === "string" && f.where_to_find) {
      const text = `${spot.notes ?? ""} ${steckbrief?.profile.where_to_find ?? ""}`.toLowerCase();
      if (!text.includes(f.where_to_find.toLowerCase())) return false;
    }
    if (typeof f.distribution === "string" && f.distribution) {
      if (
        !(steckbrief?.profile.distribution ?? "")
          .toLowerCase()
          .includes(f.distribution.toLowerCase())
      ) {
        return false;
      }
    }
    if (Array.isArray(f.usda_zones) && f.usda_zones.length > 0) {
      const zones = f.usda_zones.map(Number);
      if (!steckbrief || !zones.some((z) => steckbrief.profile.usda_hardiness_zones.includes(z))) {
        return false;
      }
    }
    if (Array.isArray(f.growth_form) && f.growth_form.length > 0) {
      if (
        !steckbrief ||
        !f.growth_form.some((g) => steckbrief.profile.growth_forms.includes(g as never))
      ) {
        return false;
      }
    }
    if (typeof f.color === "string" && f.color) {
      if (
        !steckbrief ||
        !colorsMatchFilter(steckbrief.profile.colors, f.color)
      ) {
        return false;
      }
    }
    if (Array.isArray(f.taste) && f.taste.length > 0) {
      if (!steckbrief || !f.taste.some((t) => steckbrief.profile.tastes.includes(t))) {
        return false;
      }
    }
    if (typeof f.use === "string" && f.use) {
      if (
        !steckbrief?.profile.uses.some((u) =>
          u.toLowerCase().includes(f.use!.toString().toLowerCase()),
        )
      ) {
        return false;
      }
    }
    if (typeof f.used_parts === "string" && f.used_parts) {
      if (
        !steckbrief?.profile.used_parts.some((u) =>
          u.toLowerCase().includes(f.used_parts!.toString().toLowerCase()),
        )
      ) {
        return false;
      }
    }
    if (typeof f.rarity === "string" && f.rarity) {
      if (steckbrief?.profile.rarity !== f.rarity) return false;
    }
    if (typeof f.unique_feature === "string" && f.unique_feature) {
      if (
        !(steckbrief?.profile.unique_feature ?? "")
          .toLowerCase()
          .includes(f.unique_feature.toLowerCase())
      ) {
        return false;
      }
    }

    // Größen-/Haltbarkeits-/Samen-Range (Pro-Felder greifen, sobald Werte gesetzt sind)
    if (f.size && typeof f.size === "object" && !Array.isArray(f.size)) {
      const min = Number(f.size.min);
      const max = Number(f.size.max);
      const sizeMin = steckbrief?.profile.fruit_size_cm_min;
      const sizeMax = steckbrief?.profile.fruit_size_cm_max;
      if (Number.isFinite(min) && sizeMax != null && sizeMax < min) return false;
      if (Number.isFinite(max) && sizeMin != null && sizeMin > max) return false;
    }
    if (f.shelf_life && typeof f.shelf_life === "object" && !Array.isArray(f.shelf_life)) {
      const min = Number(f.shelf_life.min);
      const max = Number(f.shelf_life.max);
      const lifeMin = steckbrief?.profile.shelf_life_days_min;
      const lifeMax = steckbrief?.profile.shelf_life_days_max;
      if (Number.isFinite(min) && lifeMax != null && lifeMax < min) return false;
      if (Number.isFinite(max) && lifeMin != null && lifeMin > max) return false;
    }
    if (f.seed_count && typeof f.seed_count === "object" && !Array.isArray(f.seed_count)) {
      const min = Number(f.seed_count.min);
      const max = Number(f.seed_count.max);
      const seedMin = steckbrief?.profile.seed_count_min;
      const seedMax = steckbrief?.profile.seed_count_max;
      if (Number.isFinite(min) && seedMax != null && seedMax < min) return false;
      if (Number.isFinite(max) && seedMin != null && seedMin > max) return false;
    }

    return true;
  });
}

export function spotsForSpecies(speciesId: string): FruitSpot[] {
  return DEMO_SPOTS.filter((s) => s.speciesId === speciesId);
}

export function listSpotSpeciesOptions() {
  return listSteckbriefe().map((s) => ({
    id: s.species.id,
    name: s.species.scientific_name,
  }));
}
