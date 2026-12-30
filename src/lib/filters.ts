/**
 * Suchfilter — Facetten mapen auf families/genera/species/species_profiles/regions.
 */

export type FilterKey =
  | "family"
  | "genus"
  | "related"
  | "continent"
  | "countries"
  | "where_to_find"
  | "distribution"
  | "usda_zones"
  | "growth_form"
  | "color"
  | "size"
  | "taste"
  | "use"
  | "used_parts"
  | "shelf_life"
  | "seed_count"
  | "rarity"
  | "unique_feature";

export type FilterControl = "text" | "select" | "multi" | "range";

export type RangeFilterValue = { min: string; max: string };

export type FilterDef = {
  key: FilterKey;
  label: string;
  control: FilterControl;
  /** Erweiterte Facette — Pro-Kennzeichnung */
  pro?: boolean;
  /** Bezug zur Schema-Tabelle/Spalte */
  schemaHint?: string;
  options?: { value: string; label: string }[];
  placeholder?: string;
  placeholderMin?: string;
  placeholderMax?: string;
};

export const GROWTH_FORM_OPTIONS = [
  { value: "tree", label: "Baum" },
  { value: "shrub", label: "Busch" },
  { value: "climber", label: "Kletterpflanze" },
  { value: "creeper", label: "Kriechpflanze" },
] as const;

export const TASTE_OPTIONS = [
  { value: "sweet", label: "süß" },
  { value: "sour", label: "sauer" },
  { value: "bitter", label: "bitter" },
  { value: "aromatic", label: "aromatisch" },
  { value: "mild", label: "mild" },
] as const;

export const RARITY_OPTIONS = [
  { value: "rare", label: "selten" },
  { value: "uncommon", label: "selten–mäßig" },
  { value: "common", label: "häufig" },
  { value: "abundant", label: "sehr häufig" },
] as const;

export const USDA_ZONE_OPTIONS = Array.from({ length: 13 }, (_, i) => {
  const z = String(i + 1);
  return { value: z, label: `Zone ${z}` };
});

export const SEARCH_FILTERS: FilterDef[] = [
  {
    key: "family",
    label: "Familie",
    control: "text",
    placeholder: "z. B. Rosaceae",
    schemaHint: "families.scientific_name",
  },
  {
    key: "genus",
    label: "Gattung",
    control: "text",
    placeholder: "z. B. Malus",
    schemaHint: "genera.scientific_name",
  },
  {
    key: "related",
    label: "Verwandte",
    control: "text",
    placeholder: "Verwandte Art",
    pro: true,
    schemaHint: "species_profiles.related_species_ids",
  },
  {
    key: "continent",
    label: "Kontinent",
    control: "select",
    schemaHint: "regions.region_type=continent",
    options: [
      { value: "europe", label: "Europa" },
      { value: "africa", label: "Afrika" },
      { value: "asia", label: "Asien" },
      { value: "australasia", label: "Australasien" },
      { value: "pacific", label: "Pazifik" },
      { value: "n_america", label: "Nordamerika" },
      { value: "s_america", label: "Südamerika" },
    ],
  },
  {
    key: "countries",
    label: "Länder",
    control: "text",
    placeholder: "Land / TDWG-Area",
    schemaHint: "regions.region_type=country",
  },
  {
    key: "where_to_find",
    label: "Wo zu finden",
    control: "text",
    placeholder: "Standort, Habitat",
    schemaHint: "species_profiles.where_to_find",
  },
  {
    key: "distribution",
    label: "Verbreitung",
    control: "text",
    placeholder: "Verbreitungsgebiet",
    schemaHint: "species_profiles.distribution",
  },
  {
    key: "usda_zones",
    label: "USDA-Winterhärtezonen",
    control: "multi",
    options: USDA_ZONE_OPTIONS,
    schemaHint: "species_profiles.usda_hardiness_zones",
  },
  {
    key: "growth_form",
    label: "Wuchsform",
    control: "multi",
    options: [...GROWTH_FORM_OPTIONS],
    schemaHint: "species_profiles.growth_forms",
  },
  {
    key: "color",
    label: "Farbe",
    control: "text",
    placeholder: "z. B. rot, gelb",
    schemaHint: "species_profiles.colors",
  },
  {
    key: "size",
    label: "Größe",
    control: "range",
    placeholderMin: "Min cm",
    placeholderMax: "Max cm",
    schemaHint: "species_profiles.fruit_size_cm_*",
  },
  {
    key: "taste",
    label: "Geschmack",
    control: "multi",
    options: [...TASTE_OPTIONS],
    schemaHint: "species_profiles.tastes",
  },
  {
    key: "use",
    label: "Verwendung",
    control: "text",
    placeholder: "frisch, Saft, …",
    schemaHint: "species_profiles.uses",
  },
  {
    key: "used_parts",
    label: "Was wird verwendet",
    control: "text",
    placeholder: "Frucht, Aril, Samen",
    schemaHint: "species_profiles.used_parts",
  },
  {
    key: "shelf_life",
    label: "Haltbarkeit",
    control: "range",
    placeholderMin: "Min Tage",
    placeholderMax: "Max Tage",
    pro: true,
    schemaHint: "species_profiles.shelf_life_days_*",
  },
  {
    key: "seed_count",
    label: "Samenanzahl",
    control: "range",
    placeholderMin: "Min",
    placeholderMax: "Max",
    pro: true,
    schemaHint: "species_profiles.seed_count_*",
  },
  {
    key: "rarity",
    label: "Häufigkeit (selten / häufig)",
    control: "select",
    options: [...RARITY_OPTIONS],
    schemaHint: "species_profiles.rarity",
  },
  {
    key: "unique_feature",
    label: "Alleinstellungsmerkmal",
    control: "text",
    placeholder: "Besonderheit",
    pro: true,
    schemaHint: "species_profiles.unique_feature",
  },
];

export type FilterValue = string | string[] | RangeFilterValue;
export type FilterValues = Partial<Record<FilterKey, FilterValue>>;

export type TraitMode = "resilient" | "strict";

export type SearchState = {
  query: string;
  filters: FilterValues;
  /** Nur Arten mit hinterlegtem Foto */
  photoOnly?: boolean;
  /** Nur Arten ohne freies Fruchtfoto — Nachpflege */
  photoOpen?: boolean;
  /** Nur Arten, deren gewähltes Foto wahrscheinlich die Frucht zeigt. */
  fruitLikely?: boolean;
  /** Einschränkung auf bestimmte Arten (Lesezeichen / Wunschliste) */
  speciesIds?: string[];
  /**
   * resilient: fehlende Merkmal-Tags bleiben als Review sichtbar.
   * strict: nur Arten mit gesetztem, passendem Tag.
   */
  traitMode?: TraitMode;
  /** Ausgeblendete Nicht-Fruchtpflanzen (`excluded`) nicht im Strom zeigen. Default: an. */
  hideExcluded?: boolean;
  /** Nur Arten mit `review_status = reviewed`. */
  reviewOnly?: boolean;
  /** Nur Arten mit markierter Bild-Nacharbeit. */
  mediaRefreshOnly?: boolean;
  /** Nur buchreife Kern-Auswahl ohne Platzhalter. */
  coreOnly?: boolean;
};

export function emptyFilterValues(): FilterValues {
  return {};
}

export function emptySearchState(): SearchState {
  return {
    query: "",
    filters: emptyFilterValues(),
    traitMode: "resilient",
    hideExcluded: true,
    reviewOnly: false,
    mediaRefreshOnly: false,
    coreOnly: false,
  };
}

export function curationFromSearch(
  search: Pick<SearchState, "hideExcluded" | "reviewOnly"> | null | undefined,
): { hideExcluded: boolean; reviewOnly: boolean } {
  return {
    hideExcluded: search?.hideExcluded !== false,
    reviewOnly: Boolean(search?.reviewOnly),
  };
}

export function intersectSpeciesIds(
  current: string[] | undefined,
  next: string[],
): string[] {
  if (!current) return next;
  const allow = new Set(next);
  return current.filter((id) => allow.has(id));
}

export function freeFilters(): FilterDef[] {
  return SEARCH_FILTERS.filter((f) => !f.pro);
}

export function proFilters(): FilterDef[] {
  return SEARCH_FILTERS.filter((f) => f.pro);
}
