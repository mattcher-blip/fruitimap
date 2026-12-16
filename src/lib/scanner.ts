/**
 * Frucht-Scanner — Demo-Identifikation per Foto/Stichwort.
 * Treffer verknüpfen species_id mit Steckbrief, Karte, Notizen, Wishlist, Rezepte/Pairing.
 */

import { listSteckbriefe, type SpeciesSteckbrief } from "@/lib/species";
import type { SearchState } from "@/lib/filters";

export type ScanMatch = {
  id: string;
  speciesId: string;
  scientificName: string;
  vernacularName?: string;
  confidence: number;
  reason: string;
  pro?: boolean;
};

export type ScanResult = {
  source: "photo" | "query";
  label: string;
  matches: ScanMatch[];
  createdAt: string;
};

/** Heuristische Demo-Erkennung anhand Dateiname / Stichwort. */
export function identifyFromText(input: string): ScanMatch[] {
  const q = input.trim().toLowerCase();
  if (!q) return [];

  const all = listSteckbriefe();
  const scored: ScanMatch[] = [];

  for (const item of all) {
    const vernacular = item.vernacular_names.find((n) => n.is_preferred)?.name;
    const tokens = [
      item.species.scientific_name,
      item.genus.scientific_name,
      item.family.scientific_name,
      vernacular,
      ...item.profile.colors,
      ...item.profile.uses,
    ]
      .filter(Boolean)
      .map((t) => String(t).toLowerCase());

    let score = 0;
    const hits: string[] = [];
    for (const token of tokens) {
      if (!token) continue;
      if (q.includes(token) || token.includes(q) || q.split(/\s+/).some((p) => token.includes(p))) {
        score += token.length > 4 ? 3 : 2;
        hits.push(token);
      }
    }
    // Dateiname-Heuristik
    if (/apfel|apple|malus/.test(q) && item.species.id === "sp-malus-domestica") {
      score += 5;
      hits.push("apfel");
    }
    if (/birne|pear|pyrus/.test(q) && item.species.id === "sp-pyrus-communis") {
      score += 5;
      hits.push("birne");
    }
    if (/feige|fig|ficus/.test(q) && item.species.id === "sp-ficus-carica") {
      score += 5;
      hits.push("feige");
    }

    if (score <= 0) continue;
    const confidence = Math.min(0.97, 0.45 + score * 0.08);
    scored.push({
      id: `match-${item.species.id}`,
      speciesId: item.species.id,
      scientificName: item.species.scientific_name,
      vernacularName: vernacular,
      confidence,
      reason: hits.slice(0, 3).join(", ") || "Ähnlichkeit",
    });
  }

  scored.sort((a, b) => b.confidence - a.confidence);

  if (scored.length === 0) {
    // Fallback: Top-Arten als unsichere Vorschläge
    return all.slice(0, 2).map((item, idx) => ({
      id: `fallback-${item.species.id}`,
      speciesId: item.species.id,
      scientificName: item.species.scientific_name,
      vernacularName: item.vernacular_names.find((n) => n.is_preferred)?.name,
      confidence: idx === 0 ? 0.42 : 0.31,
      reason: "Unsicherer Vorschlag",
      pro: idx === 1,
    }));
  }

  // Zweit-/Dritttreffer teilweise als Pro markieren
  return scored.slice(0, 4).map((m, idx) => (idx >= 2 ? { ...m, pro: true } : m));
}

export function identifyFromFileName(fileName: string): ScanMatch[] {
  return identifyFromText(fileName.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " "));
}

export function filterScanMatches(
  matches: ScanMatch[],
  search: SearchState,
): ScanMatch[] {
  const q = search.query.trim().toLowerCase();
  const f = search.filters;

  return matches.filter((match) => {
    const item = listSteckbriefe().find((s) => s.species.id === match.speciesId);

    // Live-Supabase-IDs haben oft kein lokales Demo-Profil — Freitext auf Match-Feldern
    if (!item) {
      if (q) {
        const hay =
          `${match.scientificName} ${match.vernacularName ?? ""} ${match.reason}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    }

    const p = item.profile;

    if (q) {
      const hay =
        `${match.scientificName} ${match.vernacularName ?? ""} ${match.reason} ${item.family.scientific_name} ${item.genus.scientific_name}`.toLowerCase();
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
    if (typeof f.related === "string" && f.related) {
      const needle = f.related.toLowerCase();
      if (!item.related.some((r) => r.scientific_name.toLowerCase().includes(needle))) {
        return false;
      }
    }
    if (typeof f.where_to_find === "string" && f.where_to_find) {
      if (!(p.where_to_find ?? "").toLowerCase().includes(f.where_to_find.toLowerCase())) {
        return false;
      }
    }
    if (typeof f.distribution === "string" && f.distribution) {
      if (!(p.distribution ?? "").toLowerCase().includes(f.distribution.toLowerCase())) {
        return false;
      }
    }
    if (Array.isArray(f.usda_zones) && f.usda_zones.length > 0) {
      const zones = f.usda_zones.map(Number);
      if (!zones.some((z) => p.usda_hardiness_zones.includes(z))) return false;
    }
    if (Array.isArray(f.growth_form) && f.growth_form.length > 0) {
      if (!f.growth_form.some((g) => p.growth_forms.includes(g as never))) return false;
    }
    if (typeof f.color === "string" && f.color) {
      if (!p.colors.some((c) => c.toLowerCase().includes(f.color!.toString().toLowerCase()))) {
        return false;
      }
    }
    if (Array.isArray(f.taste) && f.taste.length > 0) {
      if (!f.taste.some((t) => p.tastes.includes(t))) return false;
    }
    if (typeof f.use === "string" && f.use) {
      if (!p.uses.some((u) => u.toLowerCase().includes(f.use!.toString().toLowerCase()))) {
        return false;
      }
    }
    if (typeof f.used_parts === "string" && f.used_parts) {
      if (
        !p.used_parts.some((u) =>
          u.toLowerCase().includes(f.used_parts!.toString().toLowerCase()),
        )
      ) {
        return false;
      }
    }
    if (typeof f.rarity === "string" && f.rarity && p.rarity !== f.rarity) {
      return false;
    }
    if (typeof f.unique_feature === "string" && f.unique_feature) {
      if (!(p.unique_feature ?? "").toLowerCase().includes(f.unique_feature.toLowerCase())) {
        return false;
      }
    }
    if (f.size && typeof f.size === "object" && !Array.isArray(f.size)) {
      const min = Number(f.size.min);
      const max = Number(f.size.max);
      if (Number.isFinite(min) && p.fruit_size_cm_max != null && p.fruit_size_cm_max < min) {
        return false;
      }
      if (Number.isFinite(max) && p.fruit_size_cm_min != null && p.fruit_size_cm_min > max) {
        return false;
      }
    }
    if (f.shelf_life && typeof f.shelf_life === "object" && !Array.isArray(f.shelf_life)) {
      const min = Number(f.shelf_life.min);
      const max = Number(f.shelf_life.max);
      if (Number.isFinite(min) && p.shelf_life_days_max != null && p.shelf_life_days_max < min) {
        return false;
      }
      if (Number.isFinite(max) && p.shelf_life_days_min != null && p.shelf_life_days_min > max) {
        return false;
      }
    }
    if (f.seed_count && typeof f.seed_count === "object" && !Array.isArray(f.seed_count)) {
      const min = Number(f.seed_count.min);
      const max = Number(f.seed_count.max);
      if (Number.isFinite(min) && p.seed_count_max != null && p.seed_count_max < min) {
        return false;
      }
      if (Number.isFinite(max) && p.seed_count_min != null && p.seed_count_min > max) {
        return false;
      }
    }
    return true;
  });
}

export function steckbriefForMatch(match: ScanMatch): SpeciesSteckbrief | undefined {
  return listSteckbriefe().find((s) => s.species.id === match.speciesId);
}
