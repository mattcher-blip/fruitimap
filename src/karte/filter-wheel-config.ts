import type { FilterKey, FilterValue, RangeFilterValue } from "@/lib/filters";

export type WheelMainId =
  | "color"
  | "taste"
  | "usda_zones"
  | "growth_form"
  | "size"
  | "use"
  | "rarity"
  | "shelf_life";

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
  /** Kurzzeichen im Dot (ohne Emoji) */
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
      { id: "gelb", label: "Gelb", value: "gelb" },
      { id: "orange", label: "Orange", value: "orange" },
      { id: "gruen", label: "Grün", value: "grün" },
      { id: "violett", label: "Violett", value: "violett" },
      { id: "blau", label: "Blau", value: "blau" },
      { id: "weiss", label: "Weiß", value: "weiß" },
      { id: "braun", label: "Braun", value: "braun" },
      { id: "schwarz", label: "Schwarz", value: "schwarz" },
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
      { id: "sweet", label: "süß", value: ["sweet"] },
      { id: "sour", label: "sauer", value: ["sour"] },
      { id: "bitter", label: "bitter", value: ["bitter"] },
      { id: "aromatic", label: "aromatisch / fruchtig", value: ["aromatic"] },
      { id: "mild", label: "mild", value: ["mild"] },
      { id: "tart", label: "herb", value: ["sour"] },
    ],
  },
  {
    id: "usda_zones",
    label: "USDA-Zone",
    description: "Winterhärtezone wählen",
    color: "#0284c7",
    glyph: "US",
    filterKey: "usda_zones",
    fine: Array.from({ length: 13 }, (_, i) => {
      const z = String(i + 1);
      return { id: `z${z}`, label: `Zone ${z}`, value: [z] };
    }),
  },
  {
    id: "growth_form",
    label: "Wuchsform",
    description: "Baum, Busch, Kletter- oder Kriechpflanze",
    color: "#16a34a",
    glyph: "Wu",
    filterKey: "growth_form",
    fine: [
      { id: "tree", label: "Baum", value: ["tree"] },
      { id: "shrub", label: "Busch", value: ["shrub"] },
      { id: "climber", label: "Kletterpflanze", value: ["climber"] },
      { id: "creeper", label: "Kriechpflanze", value: ["creeper"] },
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
      { id: "s", label: "klein (< 3 cm)", value: { min: "", max: "3" } satisfies RangeFilterValue },
      { id: "m", label: "mittel (3–8 cm)", value: { min: "3", max: "8" } satisfies RangeFilterValue },
      { id: "l", label: "groß (8–15 cm)", value: { min: "8", max: "15" } satisfies RangeFilterValue },
      { id: "xl", label: "sehr groß (> 15 cm)", value: { min: "15", max: "" } satisfies RangeFilterValue },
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
      { id: "frisch", label: "frisch", value: "frisch" },
      { id: "saft", label: "Saft", value: "Saft" },
      { id: "kochen", label: "kochen", value: "kochen" },
      { id: "backen", label: "backen", value: "Backen" },
      { id: "trocken", label: "trocknen", value: "trocken" },
      { id: "oel", label: "Öl", value: "Öl" },
      { id: "human_food", label: "Nahrung", value: "human_food" },
    ],
  },
  {
    id: "rarity",
    label: "Häufigkeit",
    description: "selten bis häufig",
    color: "#0f766e",
    glyph: "Ha",
    filterKey: "rarity",
    fine: [
      { id: "rare", label: "selten", value: "rare" },
      { id: "uncommon", label: "selten–mäßig", value: "uncommon" },
      { id: "common", label: "häufig", value: "common" },
      { id: "abundant", label: "sehr häufig", value: "abundant" },
    ],
  },
  {
    id: "shelf_life",
    label: "Haltbarkeit",
    description: "Lagerdauer in Tagen",
    color: "#4f46e5",
    glyph: "Ha",
    filterKey: "shelf_life",
    fine: [
      { id: "short", label: "kurz (< 7 Tage)", value: { min: "", max: "7" } satisfies RangeFilterValue },
      { id: "mid", label: "mittel (7–30 Tage)", value: { min: "7", max: "30" } satisfies RangeFilterValue },
      { id: "long", label: "lang (30–90 Tage)", value: { min: "30", max: "90" } satisfies RangeFilterValue },
      { id: "vlong", label: "sehr lang (> 90 Tage)", value: { min: "90", max: "" } satisfies RangeFilterValue },
    ],
  },
];

export function wheelCategoryById(id: WheelMainId): WheelMainCategory {
  return WHEEL_MAIN.find((c) => c.id === id) ?? WHEEL_MAIN[0];
}
