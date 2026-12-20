/**
 * 2-Tier-Datenmodell für Filter-Resilienz.
 *
 * Tier 1: kuratierte Top-Arten — Ziel sind vollständige Filter-Tags
 *         (colors, tastes, usda_hardiness_zones, shelf_life).
 * Tier 2: übrige Katalogarten — fehlende Tags gelten als ungeprüft,
 *         nicht als Ausschluss.
 */

export type DataTier = 1 | 2;
export type ReviewStatus = "reviewed" | "needs_review";
export type TraitMode = "resilient" | "strict";
export type MissingTrait = "color" | "taste" | "usda" | "shelf_life" | "photo";
export type MatchKind = "exact" | "unreviewed";

/** Live im Katalog vorhandene Top-Arten (Stand der Prüfung gegen species). */
export const TIER1_SCIENTIFIC_NAMES = [
  "Actinidia chinensis",
  "Ananas comosus",
  "Annona muricata",
  "Artocarpus altilis",
  "Artocarpus heterophyllus",
  "Averrhoa carambola",
  "Capsicum annuum",
  "Carica papaya",
  "Castanea sativa",
  "Citrullus lanatus",
  "Citrus medica",
  "Citrus reticulata",
  "Citrus × aurantiifolia",
  "Citrus × aurantium",
  "Citrus × limon",
  "Cocos nucifera",
  "Corylus avellana",
  "Cucumis melo",
  "Dimocarpus longan",
  "Diospyros kaki",
  "Ficus carica",
  "Fragaria vesca",
  "Fragaria × ananassa",
  "Garcinia mangostana",
  "Juglans regia",
  "Litchi chinensis",
  "Malus domestica",
  "Mangifera indica",
  "Musa acuminata",
  "Musa × paradisiaca",
  "Nephelium lappaceum",
  "Olea europaea",
  "Passiflora edulis",
  "Persea americana",
  "Phoenix dactylifera",
  "Prunus amygdalus",
  "Prunus armeniaca",
  "Prunus avium",
  "Prunus cerasus",
  "Prunus domestica",
  "Prunus persica",
  "Prunus salicina",
  "Psidium guajava",
  "Punica granatum",
  "Pyrus communis",
  "Pyrus pyrifolia",
  "Ribes nigrum",
  "Ribes rubrum",
  "Ribes uva-crispa",
  "Rubus fruticosus",
  "Rubus idaeus",
  "Solanum lycopersicum",
  "Vaccinium corymbosum",
  "Vaccinium macrocarpon",
  "Vaccinium myrtillus",
  "Vitis vinifera",
] as const;

const TIER1_SET = new Set<string>(TIER1_SCIENTIFIC_NAMES);

export const MISSING_TRAIT_LABELS: Record<MissingTrait, string> = {
  color: "Farbe fehlt",
  taste: "Geschmack fehlt",
  usda: "USDA fehlt",
  shelf_life: "Haltbarkeit fehlt",
  photo: "Foto offen",
};

export type TraitSnapshot = {
  colors?: string[] | null;
  tastes?: string[] | null;
  usda_hardiness_zones?: number[] | null;
  shelf_life_days_min?: number | null;
  shelf_life_days_max?: number | null;
};

export function isTier1Name(scientificName: string): boolean {
  return TIER1_SET.has(scientificName);
}

export function resolveDataTier(
  scientificName: string,
  stored?: number | null,
): DataTier {
  if (stored === 1 || stored === 2) return stored;
  return isTier1Name(scientificName) ? 1 : 2;
}

export function missingTraits(
  profile: TraitSnapshot,
  hasPhoto: boolean,
): MissingTrait[] {
  const missing: MissingTrait[] = [];
  if (!profile.colors?.length) missing.push("color");
  if (!profile.tastes?.length) missing.push("taste");
  if (!profile.usda_hardiness_zones?.length) missing.push("usda");
  if (profile.shelf_life_days_min == null && profile.shelf_life_days_max == null) {
    missing.push("shelf_life");
  }
  if (!hasPhoto) missing.push("photo");
  return missing;
}

export function resolveReviewStatus(
  profile: TraitSnapshot,
  stored?: string | null,
): ReviewStatus {
  if (stored === "reviewed" || stored === "needs_review") return stored;
  const incomplete =
    !profile.colors?.length ||
    !profile.tastes?.length ||
    !profile.usda_hardiness_zones?.length ||
    (profile.shelf_life_days_min == null && profile.shelf_life_days_max == null);
  return incomplete ? "needs_review" : "reviewed";
}

export function traitModeOf(mode: TraitMode | undefined): TraitMode {
  return mode === "strict" ? "strict" : "resilient";
}

export function hasSparseTraitFilter(search: {
  photoOnly?: boolean;
  filters: {
    color?: unknown;
    taste?: unknown;
    usda_zones?: unknown;
    shelf_life?: unknown;
  };
}): boolean {
  if (search.photoOnly) return true;
  const f = search.filters;
  if (typeof f.color === "string" && f.color.trim()) return true;
  if (Array.isArray(f.taste) && f.taste.length > 0) return true;
  if (Array.isArray(f.usda_zones) && f.usda_zones.length > 0) return true;
  if (f.shelf_life && typeof f.shelf_life === "object" && !Array.isArray(f.shelf_life)) {
    const range = f.shelf_life as { min?: string; max?: string };
    if (range.min || range.max) return true;
  }
  return false;
}
