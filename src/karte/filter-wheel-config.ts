import type { FilterKey, FilterValue, RangeFilterValue } from "@/lib/filters";

export type WheelMainId =
  | "color"
  | "taste"
  | "usda_zones"
  | "use"
  | "growth_form"
  | "size"
  | "rarity"
  | "shelf_life"
  | "continent"
  | "seed_count";

export type WheelFineOption = {
  id: string;
  label: string;
  value: FilterValue;
};

export type WheelMainCategory = {
  id: WheelMainId;
  label: string;
  description: string;
  color: string;
  glyph: string;
  filterKey: FilterKey;
  fine: WheelFineOption[];
};

export const WHEEL_MAIN: WheelMainCategory[] = [
  {
    id: "color",
    label: "Farbe",
    description: "Fruchtfarbe wählen",
    color: "#e11d48",
    glyph: "Fa",
    filterKey: "color",
    fine: [
      { id: "rot", label: "Rot", value: "rot" },
      { id: "orange", label: "Orange", value: "orange" },
      { id: "gelb", label: "Gelb", value: "gelb" },
      { id: "gruen", label: "Grün", value: "grün" },
      { id: "blau", label: "Blau", value: "blau" },
      { id: "violett", label: "Violett", value: "violett" },
      { id: "braun", label: "Braun", value: "braun" },
      { id: "weiss", label: "Weiß", value: "weiß" },
      { id: "schwarz", label: "Schwarz", value: "schwarz" },
      { id: "mehrfarbig", label: "Mehrfarbig", value: "mehrfarbig" },
    ],
  },
  {
    id: "taste",
    label: "Geschmack",
    description: "Geschmacksprofil fein abstimmen",
    color: "#ca8a04",
    glyph: "Ge",
    filterKey: "taste",
    fine: [
      { id: "sweet", label: "Süß", value: ["sweet"] },
      { id: "sour", label: "Sauer", value: ["sour"] },
      { id: "sweet_sour", label: "Süß-sauer", value: ["sweet", "sour"] },
      { id: "bitter", label: "Bitter", value: ["bitter"] },
      { id: "tart", label: "Herb", value: ["sour"] },
      { id: "fruity", label: "Fruchtig", value: ["aromatic"] },
      { id: "mild", label: "Mild", value: ["mild"] },
      { id: "spicy", label: "Würzig", value: ["aromatic"] },
      { id: "nutty", label: "Nussig", value: ["mild"] },
      { id: "creamy", label: "Cremig", value: ["mild"] },
    ],
  },
  {
    id: "usda_zones",
    label: "USDA-Zone",
    description: "Winterhärtezone wählen",
    color: "#0284c7",
    glyph: "US",
    filterKey: "usda_zones",
    fine: [
      { id: "z1-3", label: "Zone 1–3", value: ["1", "2", "3"] },
      { id: "z4", label: "Zone 4", value: ["4"] },
      { id: "z5", label: "Zone 5", value: ["5"] },
      { id: "z6", label: "Zone 6", value: ["6"] },
      { id: "z7", label: "Zone 7", value: ["7"] },
      { id: "z8", label: "Zone 8", value: ["8"] },
      { id: "z9", label: "Zone 9", value: ["9"] },
      { id: "z10", label: "Zone 10", value: ["10"] },
      { id: "z11", label: "Zone 11", value: ["11"] },
      { id: "z12-13", label: "Zone 12–13", value: ["12", "13"] },
    ],
  },
  {
    id: "use",
    label: "Verwendung",
    description: "Kulinarische Nutzung",
    color: "#ea580c",
    glyph: "Ve",
    filterKey: "use",
    fine: [
      { id: "frisch", label: "Frischverzehr", value: "frisch" },
      { id: "saft", label: "Saft/Smoothie", value: "Saft" },
      { id: "marmelade", label: "Marmelade", value: "Marmelade" },
      { id: "kochen", label: "Kochen/Backen", value: "kochen" },
      { id: "trocken", label: "Trocknen", value: "trocken" },
      { id: "ferment", label: "Fermentieren", value: "ferment" },
      { id: "gewuerz", label: "Gewürz", value: "Gewürz" },
      { id: "tee", label: "Tee", value: "Tee" },
    ],
  },
  {
    id: "growth_form",
    label: "Wuchsform",
    description: "Wuchsform der Pflanze",
    color: "#16a34a",
    glyph: "Wu",
    filterKey: "growth_form",
    fine: [
      { id: "tree", label: "Baum", value: ["tree"] },
      { id: "shrub", label: "Busch/Strauch", value: ["shrub"] },
      { id: "climber", label: "Kletterpflanze", value: ["climber"] },
      { id: "creeper", label: "Kriechpflanze", value: ["creeper"] },
      { id: "herb", label: "Kraut/Staude", value: ["creeper"] },
      { id: "palm", label: "Palme", value: ["tree"] },
    ],
  },
  {
    id: "size",
    label: "Größe",
    description: "Fruchtgröße in cm",
    color: "#9333ea",
    glyph: "Gr",
    filterKey: "size",
    fine: [
      { id: "tiny", label: "Winzig (< 1 cm)", value: { min: "", max: "1" } satisfies RangeFilterValue },
      { id: "small", label: "Klein (1–3 cm)", value: { min: "1", max: "3" } satisfies RangeFilterValue },
      { id: "medium", label: "Mittel (3–8 cm)", value: { min: "3", max: "8" } satisfies RangeFilterValue },
      { id: "large", label: "Groß (8–15 cm)", value: { min: "8", max: "15" } satisfies RangeFilterValue },
      { id: "huge", label: "Riesig (> 15 cm)", value: { min: "15", max: "" } satisfies RangeFilterValue },
    ],
  },
  {
    id: "rarity",
    label: "Häufigkeit",
    description: "selten bis häufig",
    color: "#0f766e",
    glyph: "Hf",
    filterKey: "rarity",
    fine: [
      { id: "abundant", label: "Sehr häufig", value: "abundant" },
      { id: "common", label: "Häufig", value: "common" },
      { id: "uncommon", label: "Mäßig", value: "uncommon" },
      { id: "rare", label: "Selten", value: "rare" },
      { id: "very_rare", label: "Sehr selten / Rarität", value: "rare" },
    ],
  },
  {
    id: "shelf_life",
    label: "Haltbarkeit",
    description: "Lagerdauer",
    color: "#4f46e5",
    glyph: "Ha",
    filterKey: "shelf_life",
    fine: [
      { id: "vshort", label: "Sehr kurz (1–2 Tage)", value: { min: "", max: "2" } satisfies RangeFilterValue },
      { id: "short", label: "Kurz (3–7 Tage)", value: { min: "3", max: "7" } satisfies RangeFilterValue },
      { id: "mid", label: "Mittel (1–3 Wochen)", value: { min: "7", max: "21" } satisfies RangeFilterValue },
      { id: "long", label: "Lang (> 1 Monat)", value: { min: "30", max: "" } satisfies RangeFilterValue },
    ],
  },
  {
    id: "continent",
    label: "Kontinent / Region",
    description: "Verbreitungsregion",
    color: "#0ea5e9",
    glyph: "Ko",
    filterKey: "continent",
    fine: [
      { id: "europe", label: "Europa", value: "europe" },
      { id: "asia", label: "Asien", value: "asia" },
      { id: "africa", label: "Afrika", value: "africa" },
      { id: "n_america", label: "Nordamerika", value: "n_america" },
      { id: "s_america", label: "Südamerika", value: "s_america" },
      { id: "australasia", label: "Ozeanien", value: "australasia" },
      { id: "caribbean", label: "Karibik", value: "s_america" },
    ],
  },
  {
    id: "seed_count",
    label: "Samenanzahl",
    description: "Kerne und Samen",
    color: "#a16207",
    glyph: "Sa",
    filterKey: "seed_count",
    fine: [
      { id: "none", label: "Samenlos", value: { min: "", max: "0" } satisfies RangeFilterValue },
      { id: "one", label: "1 Kern (Steinfrucht)", value: { min: "1", max: "1" } satisfies RangeFilterValue },
      { id: "few", label: "Wenige (2–5)", value: { min: "2", max: "5" } satisfies RangeFilterValue },
      { id: "many", label: "Viele (> 5)", value: { min: "6", max: "" } satisfies RangeFilterValue },
    ],
  },
];

export function wheelCategoryById(id: WheelMainId): WheelMainCategory {
  return WHEEL_MAIN.find((c) => c.id === id) ?? WHEEL_MAIN[0];
}

export type ActiveFilterChip = {
  id: string;
  categoryId: WheelMainId;
  filterKey: FilterKey;
  label: string;
  fineId: string;
};
