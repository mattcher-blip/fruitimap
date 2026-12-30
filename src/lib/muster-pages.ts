/** Drei Referenzfrüchte für die 3:4-Musterseiten. */

export const MUSTER_PAGE_COUNT = 4;

export const MUSTER_SPECIES_IDS = [
  "15f540ad-944b-4c2c-a7df-c577ebcedfd1", // Selenicereus undatus
  "a8ad1a20-8467-4d7b-856c-05e4778374f3", // Averrhoa carambola
  "feb289da-7a00-4408-809c-0348952818ec", // Mangifera indica
] as const;

const MUSTER_TITLES: Record<string, Record<string, string>> = {
  "15f540ad-944b-4c2c-a7df-c577ebcedfd1": {
    de: "Drachenfrucht",
    en: "Dragon fruit",
    es: "Pitahaya",
    pt: "Pitaia",
    fr: "Fruit du dragon",
    it: "Frutto del drago",
    ja: "ドラゴンフルーツ",
  },
  "a8ad1a20-8467-4d7b-856c-05e4778374f3": {
    de: "Sternfrucht",
    en: "Starfruit",
    es: "Carambola",
    pt: "Carambola",
    fr: "Carambole",
    it: "Carambola",
    ja: "スターフルーツ",
  },
  "feb289da-7a00-4408-809c-0348952818ec": {
    de: "Mango",
    en: "Mango",
    es: "Mango",
    pt: "Manga",
    fr: "Mangue",
    it: "Mango",
    ja: "マンゴー",
  },
};

export function isMusterSpecies(speciesId: string | null | undefined): boolean {
  return Boolean(speciesId && MUSTER_SPECIES_IDS.includes(speciesId as (typeof MUSTER_SPECIES_IDS)[number]));
}

export function musterTitle(
  speciesId: string,
  language: string,
  fallback: string,
): string {
  const titles = MUSTER_TITLES[speciesId];
  if (!titles) return fallback;
  return titles[language] ?? titles.de ?? fallback;
}
