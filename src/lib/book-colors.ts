/** Kontextgebundene Buchfarben — Namespaces dürfen sich farblich überschneiden. */

import type { FilterValues } from "@/lib/filters";
import type { BookSortMode } from "@/lib/book-sort";

export type BookColorDimension = "family" | "usda" | "flavor" | "index";

export type BookPaint = {
  fill: string;
  ink: string;
  border: string;
  inkDark: string;
  borderDark: string;
  chipInk: string;
  chipInkDark: string;
};

const FAMILY_OVERRIDES: Record<string, string> = {
  Myrtaceae: "#2f9e6b",
  Annonaceae: "#c4a15a",
  Rutaceae: "#e0b423",
  Sapotaceae: "#d08a3a",
  Moraceae: "#3f8f4a",
  Passifloraceae: "#8b5cf6",
};

const FLAVOR_COLORS: Record<string, string> = {
  sweet: "#e0a325",
  mild: "#9bbb4a",
  aromatic: "#e07a3d",
  sour: "#3aa36a",
  bitter: "#7a6a5a",
  creamy: "#e6c98a",
  nutty: "#a16207",
  spicy: "#d4522a",
};

const USDA_COLORS: Record<number, string> = {
  1: "#4f8ec9",
  2: "#3f9ec4",
  3: "#2aa3b5",
  4: "#2aa38a",
  5: "#3aa36a",
  6: "#7aaa3a",
  7: "#c4b02a",
  8: "#e0a325",
  9: "#e08a2a",
  10: "#e06a2a",
  11: "#d4522a",
  12: "#c43d2a",
  13: "#b4332a",
};

const INDEX_COLORS: Record<string, string> = {
  curated: "#b0893a",
  family: "#5b6b7a",
  scientific: "#4d6478",
  vernacular: "#5d6d62",
  flavor: "#8a6244",
  usda: "#4d6d7a",
  default: "#5b6b7a",
};

function hashHue(value: string): number {
  let hash = 0;
  for (const ch of value.trim().toLowerCase()) {
    hash = (hash * 33 + ch.charCodeAt(0)) >>> 0;
  }
  return hash % 360;
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  const sat = s / 100;
  const lig = l / 100;
  const a = sat * Math.min(lig, 1 - lig);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    return lig - a * Math.max(Math.min(k - 3, 9 - k, 1), -1);
  };
  return [Math.round(f(0) * 255), Math.round(f(8) * 255), Math.round(f(4) * 255)];
}

function parseColor(color: string): [number, number, number] | null {
  const hex = color.trim();
  if (/^#([0-9a-f]{6})$/i.test(hex)) {
    return [
      Number.parseInt(hex.slice(1, 3), 16),
      Number.parseInt(hex.slice(3, 5), 16),
      Number.parseInt(hex.slice(5, 7), 16),
    ];
  }
  return null;
}

function relativeLuminance(color: string): number {
  const rgb = parseColor(color) ?? hslToRgb(hashHue(color), 42, 46);
  const channel = (value: number) => {
    const n = value / 255;
    return n <= 0.03928 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(rgb[0]) + 0.7152 * channel(rgb[1]) + 0.0722 * channel(rgb[2]);
}

function mixToward(fill: string, target: [number, number, number], amount: number): string {
  const rgb = parseColor(fill) ?? hslToRgb(hashHue(fill), 42, 46);
  const mixed = rgb.map((value, index) =>
    Math.round(value + (target[index] - value) * amount),
  );
  return `#${mixed.map((n) => n.toString(16).padStart(2, "0")).join("")}`;
}

export function paintFromFill(fill: string): BookPaint {
  const luminance = relativeLuminance(fill);
  const light = luminance > 0.42;
  return {
    fill,
    ink: light ? "#1c241f" : "#fffdf8",
    border: light ? "rgba(28, 36, 31, 0.28)" : fill,
    inkDark: "#f4f7fb",
    borderDark: light ? "rgba(244, 247, 251, 0.55)" : fill,
    chipInk: luminance > 0.22 ? mixToward(fill, [28, 36, 31], 0.72) : fill,
    chipInkDark: luminance < 0.18 ? mixToward(fill, [244, 247, 251], 0.72) : "#f4f7fb",
  };
}

export function getFamilyColor(familyName: string): string {
  const name = familyName.trim();
  if (FAMILY_OVERRIDES[name]) return FAMILY_OVERRIDES[name];
  const hue = hashHue(name || "Familie");
  const [r, g, b] = hslToRgb(hue, 46, 44);
  return `#${[r, g, b].map((n) => n.toString(16).padStart(2, "0")).join("")}`;
}

export function getUsdaColor(zone: number): string {
  const rounded = Math.min(13, Math.max(1, Math.round(zone)));
  return USDA_COLORS[rounded] ?? USDA_COLORS[7];
}

export function getFlavorColor(flavorTag: string): string {
  const key = flavorTag.trim().toLowerCase();
  return FLAVOR_COLORS[key] ?? "#c4a15a";
}

export function getIndexColor(mode: string): string {
  return INDEX_COLORS[mode] ?? INDEX_COLORS.default;
}

export function resolveBookDimension(input: {
  sort: BookSortMode;
  filters?: FilterValues;
}): BookColorDimension {
  const filters = input.filters ?? {};
  if (Array.isArray(filters.taste) && filters.taste.length) return "flavor";
  if (Array.isArray(filters.usda_zones) && filters.usda_zones.length) return "usda";
  if (typeof filters.family === "string" && filters.family.trim()) return "family";
  if (input.sort === "family") return "family";
  if (input.sort === "usda") return "usda";
  if (input.sort === "flavor") return "flavor";
  return "index";
}

export function resolveBookFill(input: {
  dimension: BookColorDimension;
  sort: BookSortMode;
  familyName?: string | null;
  usdaZones?: number[] | null;
  tastes?: string[] | null;
  filters?: FilterValues;
}): string {
  if (input.dimension === "family") {
    const familyFilter =
      typeof input.filters?.family === "string" ? input.filters.family.trim() : "";
    return getFamilyColor(familyFilter || input.familyName || "Familie");
  }
  if (input.dimension === "usda") {
    const filterZones = Array.isArray(input.filters?.usda_zones)
      ? input.filters.usda_zones.map(Number).filter((zone) => Number.isFinite(zone))
      : [];
    const zones = filterZones.length ? filterZones : (input.usdaZones ?? []);
    const zone = zones.length ? Math.min(...zones) : 7;
    return getUsdaColor(zone);
  }
  if (input.dimension === "flavor") {
    const filterTastes = Array.isArray(input.filters?.taste) ? input.filters.taste : [];
    const taste = filterTastes[0] || input.tastes?.[0] || "aromatic";
    return getFlavorColor(String(taste));
  }
  return getIndexColor(input.sort);
}

export function resolveBookPaint(input: {
  sort: BookSortMode;
  familyName?: string | null;
  usdaZones?: number[] | null;
  tastes?: string[] | null;
  filters?: FilterValues;
}): BookPaint & { dimension: BookColorDimension } {
  const dimension = resolveBookDimension(input);
  const fill = resolveBookFill({ ...input, dimension });
  return { dimension, ...paintFromFill(fill) };
}
