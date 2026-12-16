/**
 * Suchfilter-Definitionen für Frucht-Buch / Karte / Scanner.
 * Werte spiegeln species_profiles + regions aus dem Supabase-Schema wider.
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

export type FilterDef = {
  key: FilterKey;
  label: string;
  control: FilterControl;
  /** true = erweiterte Facetten hinter Pro-Hinweis */
  pro?: boolean;
  options?: { value: string; label: string }[];
  placeholder?: string;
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
  { key: "family", label: "Familie", control: "text", placeholder: "z. B. Rosaceae" },
  { key: "genus", label: "Gattung", control: "text", placeholder: "z. B. Malus" },
  { key: "related", label: "Verwandte", control: "text", placeholder: "Verwandte Art", pro: true },
  { key: "continent", label: "Kontinent", control: "select", options: [
    { value: "europe", label: "Europa" },
    { value: "africa", label: "Afrika" },
    { value: "asia", label: "Asien" },
    { value: "australasia", label: "Australasien" },
    { value: "pacific", label: "Pazifik" },
    { value: "n_america", label: "Nordamerika" },
    { value: "s_america", label: "Südamerika" },
  ]},
  { key: "countries", label: "Länder", control: "text", placeholder: "Land / TDWG-Area" },
  { key: "where_to_find", label: "Wo zu finden", control: "text", placeholder: "Standort, Habitat" },
  { key: "distribution", label: "Verbreitung", control: "text", placeholder: "Verbreitungsgebiet" },
  { key: "usda_zones", label: "USDA-Winterhärtezonen", control: "multi", options: USDA_ZONE_OPTIONS },
  { key: "growth_form", label: "Wuchsform", control: "multi", options: [...GROWTH_FORM_OPTIONS] },
  { key: "color", label: "Farbe", control: "text", placeholder: "z. B. rot, gelb" },
  { key: "size", label: "Größe", control: "range", placeholder: "cm" },
  { key: "taste", label: "Geschmack", control: "multi", options: [...TASTE_OPTIONS] },
  { key: "use", label: "Verwendung", control: "text", placeholder: "frisch, Saft, …" },
  { key: "used_parts", label: "Was wird verwendet", control: "text", placeholder: "Frucht, Aril, Samen" },
  { key: "shelf_life", label: "Haltbarkeit / Lagerfähigkeit", control: "range", placeholder: "Tage", pro: true },
  { key: "seed_count", label: "Samenanzahl", control: "range", placeholder: "Anzahl", pro: true },
  { key: "rarity", label: "Häufigkeit (selten / häufig)", control: "select", options: [...RARITY_OPTIONS] },
  { key: "unique_feature", label: "Alleinstellungsmerkmal", control: "text", placeholder: "Besonderheit", pro: true },
];

export type FilterValues = Partial<Record<FilterKey, string | string[]>>;

export function emptyFilterValues(): FilterValues {
  return {};
}
