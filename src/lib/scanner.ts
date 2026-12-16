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
    if (!item) return false;

    if (q) {
      const hay = `${match.scientificName} ${match.vernacularName ?? ""} ${match.reason}`.toLowerCase();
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
    if (Array.isArray(f.taste) && f.taste.length > 0) {
      if (!f.taste.some((t) => item.profile.tastes.includes(t))) return false;
    }
    if (Array.isArray(f.growth_form) && f.growth_form.length > 0) {
      if (!f.growth_form.some((g) => item.profile.growth_forms.includes(g as never))) {
        return false;
      }
    }
    if (typeof f.color === "string" && f.color) {
      if (!item.profile.colors.some((c) => c.toLowerCase().includes(f.color!.toString().toLowerCase()))) {
        return false;
      }
    }
    if (typeof f.rarity === "string" && f.rarity && item.profile.rarity !== f.rarity) {
      return false;
    }
    return true;
  });
}

export function steckbriefForMatch(match: ScanMatch): SpeciesSteckbrief | undefined {
  return listSteckbriefe().find((s) => s.species.id === match.speciesId);
}
