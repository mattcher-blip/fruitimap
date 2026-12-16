import type { SearchState } from "@/lib/filters";
import { getSteckbriefById, listSteckbriefe } from "@/lib/species";

export type RecipeSuggestion = {
  id: string;
  title: string;
  summary: string;
  species_ids: string[];
  tastes: string[];
  uses: string[];
  pro?: boolean;
};

export const DEMO_RECIPES: RecipeSuggestion[] = [
  {
    id: "rec-apfel-most",
    title: "Streuobst-Most",
    summary: "Süße und säuerliche Äpfel pressen — klassische Verwendung für Malus.",
    species_ids: ["sp-malus-domestica"],
    tastes: ["sweet", "sour"],
    uses: ["Most", "Saft"],
  },
  {
    id: "rec-apfel-birne-kompott",
    title: "Apfel-Birnen-Kompott",
    summary: "Verwandte Rosengewächse gemeinsam köcheln — mild-aromatisch.",
    species_ids: ["sp-malus-domestica", "sp-pyrus-communis"],
    tastes: ["sweet", "aromatic"],
    uses: ["Kompott", "Backen"],
  },
  {
    id: "rec-feigen-konfituere",
    title: "Feigen-Konfitüre",
    summary: "Reife Feigen einkochen — kurze Frischhaltbarkeit, lange als Aufstrich.",
    species_ids: ["sp-ficus-carica"],
    tastes: ["sweet", "mild"],
    uses: ["Konfitüre", "trocken"],
  },
  {
    id: "rec-pairing-platte",
    title: "Pro: Pairing-Platte",
    summary: "Erweiterte Menüfolge mit mehreren Früchten und Textpaarungen.",
    species_ids: ["sp-malus-domestica", "sp-ficus-carica", "sp-pyrus-communis"],
    tastes: ["sweet", "aromatic"],
    uses: ["frisch"],
    pro: true,
  },
];

export function filterRecipes(
  recipes: RecipeSuggestion[],
  search: SearchState,
  focusSpeciesId?: string | null,
): RecipeSuggestion[] {
  const q = search.query.trim().toLowerCase();
  const f = search.filters;

  return recipes.filter((recipe) => {
    if (focusSpeciesId && !recipe.species_ids.includes(focusSpeciesId)) {
      return false;
    }
    if (q) {
      const names = recipe.species_ids
        .map((id) => getSteckbriefById(id)?.species.scientific_name ?? "")
        .join(" ");
      const hay = `${recipe.title} ${recipe.summary} ${names}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (Array.isArray(f.taste) && f.taste.length > 0) {
      if (!f.taste.some((t) => recipe.tastes.includes(t))) return false;
    }
    if (typeof f.use === "string" && f.use) {
      if (!recipe.uses.some((u) => u.toLowerCase().includes(f.use!.toString().toLowerCase()))) {
        return false;
      }
    }
    if (typeof f.family === "string" && f.family) {
      const ok = recipe.species_ids.some((id) => {
        const s = getSteckbriefById(id);
        return s?.family.scientific_name
          .toLowerCase()
          .includes(f.family!.toString().toLowerCase());
      });
      if (!ok) return false;
    }
    return true;
  });
}

export function recipesForSpecies(speciesId: string): RecipeSuggestion[] {
  return DEMO_RECIPES.filter((r) => r.species_ids.includes(speciesId) && !r.pro);
}

export function allDemoSpeciesIds(): string[] {
  return listSteckbriefe().map((s) => s.species.id);
}
