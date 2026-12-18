/**
 * Zentrale Farb-Konfiguration für Filter-Dimensionen und Feinwerte.
 * Zweifarben-Logik: Dimension = Rahmen/Hauptfarbe, Feinwert = Signet-Farbe.
 */

export const DIMENSION_COLOR_IDS = [
  "color",
  "taste",
  "usda_zones",
  "use",
  "growth_form",
  "size",
  "rarity",
  "shelf_life",
  "continent",
  "seed_count",
] as const;

export type DimensionColorId = (typeof DIMENSION_COLOR_IDS)[number];

/** Hauptfarbe je Filter-Dimension */
export const DIMENSION_COLORS: Record<DimensionColorId, string> = {
  color: "#EF4444",
  taste: "#F97316",
  usda_zones: "#0284C7",
  use: "#16A34A",
  growth_form: "#4D7C0F",
  size: "#7C3AED",
  rarity: "#D97706",
  shelf_life: "#0D9488",
  continent: "#4F46E5",
  seed_count: "#78350F",
};

/** Wertfarben für Feinfilter (Signet / Chip) */
export const VALUE_COLORS = {
  rot: "#EF4444",
  orange: "#F97316",
  gelb: "#EAB308",
  gruen: "#22C55E",
  blau: "#3B82F6",
  violett: "#8B5CF6",
  braun: "#92400E",
  weiss: "#E7E5E4",
  schwarz: "#1C1917",
  mehrfarbig: "#EC4899",
  sweet: "#F59E0B",
  sour: "#22C55E",
  sweet_sour: "#84CC16",
  bitter: "#78716C",
  tart: "#65A30D",
  fruity: "#F97316",
  mild: "#A3E635",
  spicy: "#EA580C",
  nutty: "#A16207",
  creamy: "#FDE68A",
  "z1-3": "#0EA5E9",
  z4: "#0284C7",
  z5: "#0369A1",
  z6: "#075985",
  z7: "#0C4A6E",
  z8: "#155E75",
  z9: "#164E63",
  z10: "#1E3A5F",
  z11: "#312E81",
  "z12-13": "#4C1D95",
  frisch: "#16A34A",
  saft: "#22C55E",
  marmelade: "#F59E0B",
  kochen: "#EA580C",
  trocken: "#A16207",
  ferment: "#7C3AED",
  gewuerz: "#DC2626",
  tee: "#0D9488",
  tree: "#4D7C0F",
  shrub: "#65A30D",
  climber: "#84CC16",
  creeper: "#A3E635",
  herb: "#86EFAC",
  palm: "#166534",
  tiny: "#C4B5FD",
  small: "#A78BFA",
  medium: "#8B5CF6",
  large: "#7C3AED",
  huge: "#5B21B6",
  abundant: "#FBBF24",
  common: "#F59E0B",
  uncommon: "#D97706",
  rare: "#B45309",
  very_rare: "#92400E",
  vshort: "#5EEAD4",
  short: "#2DD4BF",
  mid: "#14B8A6",
  long: "#0F766E",
  europe: "#6366F1",
  asia: "#4F46E5",
  africa: "#D97706",
  n_america: "#2563EB",
  s_america: "#DC2626",
  australasia: "#0891B2",
  caribbean: "#EC4899",
  none: "#D6D3D1",
  one: "#A8A29E",
  few: "#78716C",
  many: "#57534E",
} as const;

export type ValueColorId = keyof typeof VALUE_COLORS;

/** Aliase für Color-Filter (DE/EN/Varianten → kanonischer Schlüssel) */
export const COLOR_FILTER_ALIASES: Record<string, string[]> = {
  rot: ["rot", "red", "rouge", "rosso"],
  orange: ["orange"],
  gelb: ["gelb", "yellow", "jaune"],
  grün: ["grün", "gruen", "green", "vert"],
  blau: ["blau", "blue", "bleu"],
  violett: ["violett", "purple", "lila", "violet"],
  braun: ["braun", "brown", "marron"],
  weiß: ["weiß", "weiss", "white", "blanc"],
  schwarz: ["schwarz", "black", "noir"],
  mehrfarbig: ["mehrfarbig", "multicolor", "bunt", "mixed"],
};

function foldColor(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/ü/g, "ue")
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ß/g, "ss");
}

/** Alle Such-Tokens für einen Farbfilter-Wert (inkl. Aliase). */
export function colorFilterTokens(filterValue: string): string[] {
  const raw = filterValue.trim().toLowerCase();
  if (!raw) return [];
  const folded = foldColor(raw);
  for (const [canon, aliases] of Object.entries(COLOR_FILTER_ALIASES)) {
    const canonFold = foldColor(canon);
    if (
      foldColor(canon) === folded ||
      aliases.some((a) => foldColor(a) === folded)
    ) {
      return Array.from(
        new Set([canon, canonFold, ...aliases, ...aliases.map(foldColor), raw, folded]),
      );
    }
  }
  return [raw, folded];
}

export function colorsMatchFilter(
  profileColors: string[],
  filterValue: string,
): boolean {
  const tokens = colorFilterTokens(filterValue).map(foldColor);
  return profileColors.some((c) => {
    const n = foldColor(c);
    return tokens.some((t) => n.includes(t) || t.includes(n));
  });
}

export function valueColorFor(id: string, fallback: string): string {
  if (id in VALUE_COLORS) return VALUE_COLORS[id as ValueColorId];
  return fallback;
}

export function dimensionColor(id: string): string {
  if (id in DIMENSION_COLORS) {
    return DIMENSION_COLORS[id as DimensionColorId];
  }
  return DIMENSION_COLORS.color;
}

/** Erste bekannte Fruchtfarbe → Hex für Modal-Balken */
export function resolveFruitColorBar(colors: string[] | undefined): string {
  if (!colors?.length) return DIMENSION_COLORS.color;
  for (const c of colors) {
    const folded = foldColor(c);
    if (folded.includes("rot") || folded.includes("red")) return VALUE_COLORS.rot;
    if (folded.includes("orange")) return VALUE_COLORS.orange;
    if (folded.includes("gelb") || folded.includes("yellow"))
      return VALUE_COLORS.gelb;
    if (folded.includes("gruen") || folded.includes("green"))
      return VALUE_COLORS.gruen;
    if (folded.includes("blau") || folded.includes("blue"))
      return VALUE_COLORS.blau;
    if (folded.includes("violett") || folded.includes("purple") || folded.includes("lila"))
      return VALUE_COLORS.violett;
    if (folded.includes("braun") || folded.includes("brown"))
      return VALUE_COLORS.braun;
    if (folded.includes("weiss") || folded.includes("white"))
      return VALUE_COLORS.weiss;
    if (folded.includes("schwarz") || folded.includes("black"))
      return VALUE_COLORS.schwarz;
    if (folded.includes("mehrfarb") || folded.includes("multi"))
      return VALUE_COLORS.mehrfarbig;
  }
  return DIMENSION_COLORS.color;
}
