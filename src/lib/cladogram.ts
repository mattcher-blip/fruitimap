import type { SearchState } from "@/lib/filters";
import {
  listSteckbriefe,
  type SpeciesSteckbrief,
} from "@/lib/species";

export type CladeSpeciesNode = {
  id: string;
  scientific_name: string;
  vernacular?: string;
  related_ids: string[];
};

export type CladeGenusNode = {
  id: string;
  scientific_name: string;
  name_de: string | null;
  species: CladeSpeciesNode[];
};

export type CladeFamilyNode = {
  id: string;
  scientific_name: string;
  name_de: string | null;
  genera: CladeGenusNode[];
};

export type CladogramTree = {
  families: CladeFamilyNode[];
  relatedEdges: { from: string; to: string }[];
};

function matchesFilters(item: SpeciesSteckbrief, search: SearchState): boolean {
  const q = search.query.trim().toLowerCase();
  const f = search.filters;

  if (q) {
    const hay = [
      item.species.scientific_name,
      item.family.scientific_name,
      item.genus.scientific_name,
      ...item.vernacular_names.map((n) => n.name),
    ]
      .join(" ")
      .toLowerCase();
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
    const hit = item.related.some((r) =>
      r.scientific_name.toLowerCase().includes(needle),
    );
    if (!hit) return false;
  }
  if (Array.isArray(f.growth_form) && f.growth_form.length > 0) {
    if (!f.growth_form.some((g) => item.profile.growth_forms.includes(g as never))) {
      return false;
    }
  }
  if (typeof f.rarity === "string" && f.rarity && item.profile.rarity !== f.rarity) {
    return false;
  }
  return true;
}

export function buildCladogramTree(
  search: SearchState,
  focusGenus?: string | null,
): CladogramTree {
  let items = listSteckbriefe().filter((item) => matchesFilters(item, search));

  if (focusGenus) {
    const g = focusGenus.toLowerCase();
    const focused = items.filter((i) =>
      i.genus.scientific_name.toLowerCase().includes(g),
    );
    if (focused.length > 0) {
      // Familie der Fokus-Gattung behalten, damit Geschwister-Gattungen sichtbar bleiben
      const familyIds = new Set(focused.map((i) => i.family.id));
      items = listSteckbriefe().filter(
        (i) =>
          familyIds.has(i.family.id) &&
          matchesFilters(i, { ...search, filters: { ...search.filters, genus: undefined } }),
      );
    }
  }

  const familyMap = new Map<string, CladeFamilyNode>();

  for (const item of items) {
    let family = familyMap.get(item.family.id);
    if (!family) {
      family = {
        id: item.family.id,
        scientific_name: item.family.scientific_name,
        name_de: item.family.name_de,
        genera: [],
      };
      familyMap.set(item.family.id, family);
    }

    let genus = family.genera.find((g) => g.id === item.genus.id);
    if (!genus) {
      genus = {
        id: item.genus.id,
        scientific_name: item.genus.scientific_name,
        name_de: item.genus.name_de,
        species: [],
      };
      family.genera.push(genus);
    }

    genus.species.push({
      id: item.species.id,
      scientific_name: item.species.scientific_name,
      vernacular: item.vernacular_names.find((n) => n.is_preferred)?.name,
      related_ids: item.profile.related_species_ids,
    });
  }

  const families = Array.from(familyMap.values()).sort((a, b) =>
    a.scientific_name.localeCompare(b.scientific_name),
  );
  for (const fam of families) {
    fam.genera.sort((a, b) => a.scientific_name.localeCompare(b.scientific_name));
    for (const gen of fam.genera) {
      gen.species.sort((a, b) => a.scientific_name.localeCompare(b.scientific_name));
    }
  }

  const relatedEdges: { from: string; to: string }[] = [];
  const seen = new Set<string>();
  for (const item of items) {
    for (const relatedId of item.profile.related_species_ids) {
      const key = [item.species.id, relatedId].sort().join(":");
      if (seen.has(key)) continue;
      seen.add(key);
      relatedEdges.push({ from: item.species.id, to: relatedId });
    }
  }

  return { families, relatedEdges };
}
