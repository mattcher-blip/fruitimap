import type { FilterKey, FilterValue, RangeFilterValue } from "@/lib/filters";
import {
  DIMENSION_COLORS,
  valueColorFor,
  type DimensionColorId,
} from "@/lib/fruit-colors";

export type WheelMainId = DimensionColorId;

export type WheelFineOption = {
  id: string;
  label: string;
  value: FilterValue;
  /** Eigene Signet-/Wertfarbe (Zweifarben-Logik) */
  valueColor: string;
};

export type WheelMainCategory = {
  id: WheelMainId;
  label: string;
  description: string;
  /** Rahmen-/Hauptfarbe der Dimension */
  color: string;
  glyph: string;
  filterKey: FilterKey;
  fine: WheelFineOption[];
};

function fine(
  id: string,
  label: string,
  value: FilterValue,
  dim: WheelMainId,
): WheelFineOption {
  return {
    id,
    label,
    value,
    valueColor: valueColorFor(id, DIMENSION_COLORS[dim]),
  };
}

export const WHEEL_MAIN: WheelMainCategory[] = [
  {
    id: "color",
    label: "Farbe",
    description: "Fruchtfarbe wählen",
    color: DIMENSION_COLORS.color,
    glyph: "Fa",
    filterKey: "color",
    fine: [
      fine("rot", "Rot", "rot", "color"),
      fine("orange", "Orange", "orange", "color"),
      fine("gelb", "Gelb", "gelb", "color"),
      fine("gruen", "Grün", "grün", "color"),
      fine("blau", "Blau", "blau", "color"),
      fine("violett", "Violett", "violett", "color"),
      fine("braun", "Braun", "braun", "color"),
      fine("weiss", "Weiß", "weiß", "color"),
      fine("schwarz", "Schwarz", "schwarz", "color"),
      fine("mehrfarbig", "Mehrfarbig", "mehrfarbig", "color"),
    ],
  },
  {
    id: "taste",
    label: "Geschmack",
    description: "Geschmacksprofil fein abstimmen",
    color: DIMENSION_COLORS.taste,
    glyph: "Ge",
    filterKey: "taste",
    fine: [
      fine("sweet", "Süß", ["sweet"], "taste"),
      fine("sour", "Sauer", ["sour"], "taste"),
      fine("sweet_sour", "Süß-sauer", ["sweet", "sour"], "taste"),
      fine("bitter", "Bitter", ["bitter"], "taste"),
      fine("tart", "Herb", ["sour"], "taste"),
      fine("fruity", "Fruchtig", ["aromatic"], "taste"),
      fine("mild", "Mild", ["mild"], "taste"),
      fine("spicy", "Würzig", ["aromatic"], "taste"),
      fine("nutty", "Nussig", ["mild"], "taste"),
      fine("creamy", "Cremig", ["mild"], "taste"),
    ],
  },
  {
    id: "usda_zones",
    label: "USDA-Zone",
    description: "Winterhärtezone wählen",
    color: DIMENSION_COLORS.usda_zones,
    glyph: "US",
    filterKey: "usda_zones",
    fine: [
      fine("z1-3", "Zone 1–3", ["1", "2", "3"], "usda_zones"),
      fine("z4", "Zone 4", ["4"], "usda_zones"),
      fine("z5", "Zone 5", ["5"], "usda_zones"),
      fine("z6", "Zone 6", ["6"], "usda_zones"),
      fine("z7", "Zone 7", ["7"], "usda_zones"),
      fine("z8", "Zone 8", ["8"], "usda_zones"),
      fine("z9", "Zone 9", ["9"], "usda_zones"),
      fine("z10", "Zone 10", ["10"], "usda_zones"),
      fine("z11", "Zone 11", ["11"], "usda_zones"),
      fine("z12-13", "Zone 12–13", ["12", "13"], "usda_zones"),
    ],
  },
  {
    id: "use",
    label: "Verwendung",
    description: "Kulinarische Nutzung",
    color: DIMENSION_COLORS.use,
    glyph: "Ve",
    filterKey: "use",
    fine: [
      fine("frisch", "Frischverzehr", "frisch", "use"),
      fine("saft", "Saft/Smoothie", "Saft", "use"),
      fine("marmelade", "Marmelade", "Marmelade", "use"),
      fine("kochen", "Kochen/Backen", "kochen", "use"),
      fine("trocken", "Trocknen", "trocken", "use"),
      fine("ferment", "Fermentieren", "ferment", "use"),
      fine("gewuerz", "Gewürz", "Gewürz", "use"),
      fine("tee", "Tee", "Tee", "use"),
    ],
  },
  {
    id: "growth_form",
    label: "Wuchsform",
    description: "Wuchsform der Pflanze",
    color: DIMENSION_COLORS.growth_form,
    glyph: "Wu",
    filterKey: "growth_form",
    fine: [
      fine("tree", "Baum", ["tree"], "growth_form"),
      fine("shrub", "Busch/Strauch", ["shrub"], "growth_form"),
      fine("climber", "Kletterpflanze", ["climber"], "growth_form"),
      fine("creeper", "Kriechpflanze", ["creeper"], "growth_form"),
      fine("herb", "Kraut/Staude", ["creeper"], "growth_form"),
      fine("palm", "Palme", ["tree"], "growth_form"),
    ],
  },
  {
    id: "size",
    label: "Größe",
    description: "Fruchtgröße in cm",
    color: DIMENSION_COLORS.size,
    glyph: "Gr",
    filterKey: "size",
    fine: [
      fine("tiny", "Winzig (< 1 cm)", { min: "", max: "1" } satisfies RangeFilterValue, "size"),
      fine("small", "Klein (1–3 cm)", { min: "1", max: "3" } satisfies RangeFilterValue, "size"),
      fine("medium", "Mittel (3–8 cm)", { min: "3", max: "8" } satisfies RangeFilterValue, "size"),
      fine("large", "Groß (8–15 cm)", { min: "8", max: "15" } satisfies RangeFilterValue, "size"),
      fine("huge", "Riesig (> 15 cm)", { min: "15", max: "" } satisfies RangeFilterValue, "size"),
    ],
  },
  {
    id: "rarity",
    label: "Häufigkeit",
    description: "selten bis häufig",
    color: DIMENSION_COLORS.rarity,
    glyph: "Hf",
    filterKey: "rarity",
    fine: [
      fine("abundant", "Sehr häufig", "abundant", "rarity"),
      fine("common", "Häufig", "common", "rarity"),
      fine("uncommon", "Mäßig", "uncommon", "rarity"),
      fine("rare", "Selten", "rare", "rarity"),
      fine("very_rare", "Sehr selten / Rarität", "rare", "rarity"),
    ],
  },
  {
    id: "shelf_life",
    label: "Haltbarkeit",
    description: "Lagerdauer",
    color: DIMENSION_COLORS.shelf_life,
    glyph: "Ha",
    filterKey: "shelf_life",
    fine: [
      fine("vshort", "Sehr kurz (1–2 Tage)", { min: "", max: "2" } satisfies RangeFilterValue, "shelf_life"),
      fine("short", "Kurz (3–7 Tage)", { min: "3", max: "7" } satisfies RangeFilterValue, "shelf_life"),
      fine("mid", "Mittel (1–3 Wochen)", { min: "7", max: "21" } satisfies RangeFilterValue, "shelf_life"),
      fine("long", "Lang (> 1 Monat)", { min: "30", max: "" } satisfies RangeFilterValue, "shelf_life"),
    ],
  },
  {
    id: "continent",
    label: "Kontinent / Region",
    description: "Verbreitungsregion",
    color: DIMENSION_COLORS.continent,
    glyph: "Ko",
    filterKey: "continent",
    fine: [
      fine("europe", "Europa", "europe", "continent"),
      fine("asia", "Asien", "asia", "continent"),
      fine("africa", "Afrika", "africa", "continent"),
      fine("n_america", "Nordamerika", "n_america", "continent"),
      fine("s_america", "Südamerika", "s_america", "continent"),
      fine("australasia", "Ozeanien", "australasia", "continent"),
      fine("caribbean", "Karibik", "s_america", "continent"),
    ],
  },
  {
    id: "seed_count",
    label: "Samenanzahl",
    description: "Kerne und Samen",
    color: DIMENSION_COLORS.seed_count,
    glyph: "Sa",
    filterKey: "seed_count",
    fine: [
      fine("none", "Samenlos", { min: "", max: "0" } satisfies RangeFilterValue, "seed_count"),
      fine("one", "1 Kern (Steinfrucht)", { min: "1", max: "1" } satisfies RangeFilterValue, "seed_count"),
      fine("few", "Wenige (2–5)", { min: "2", max: "5" } satisfies RangeFilterValue, "seed_count"),
      fine("many", "Viele (> 5)", { min: "6", max: "" } satisfies RangeFilterValue, "seed_count"),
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
