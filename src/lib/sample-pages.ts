import type { SpeciesProfile, SpeciesSteckbrief, VernacularName } from "@/lib/species";

/**
 * Kuratierte Musterseiten für das DK-Artenseiten-Template.
 * Nur Referenz-Einträge — keine Katalog-weiten Schätzwerte.
 */

export type SamplePage = {
  scientificName: string;
  vernacularDe: string;
  familyNameDe: string;
  origin: string;
  tastingNote: string;
  description: string;
  profile: Pick<
    SpeciesProfile,
    | "colors"
    | "tastes"
    | "uses"
    | "growth_forms"
    | "usda_hardiness_zones"
    | "shelf_life_days_min"
    | "shelf_life_days_max"
    | "storage_notes"
    | "where_to_find"
    | "distribution"
    | "unique_feature"
    | "size_label"
    | "fruit_size_cm_min"
    | "fruit_size_cm_max"
  >;
};

export const SAMPLE_PAGES: Record<string, SamplePage> = {
  "Pouteria caimito": {
    scientificName: "Pouteria caimito",
    vernacularDe: "Abiu",
    familyNameDe: "Sapotengewächse",
    origin: "Amazonas / Südamerika",
    tastingNote:
      "Cremig, vanillig bis karamellig — süß, mild und weich im Mund.",
    description:
      "Abiu ist die Referenz-Musterseite des Fruitimap-Lexikons. Die gelbe Beere reift am immergrünen Baum und wird frisch gelöffelt.",
    profile: {
      colors: ["gelb"],
      tastes: ["sweet", "mild"],
      uses: ["frisch", "human_food"],
      growth_forms: ["tree"],
      usda_hardiness_zones: [10, 11],
      shelf_life_days_min: 3,
      shelf_life_days_max: 7,
      storage_notes: "Kühl lagern; das Fruchtfleisch dunkelt nach dem Aufschneiden nach.",
      where_to_find: "Amazonasbecken und feuchte Tropen Südamerikas, regional auch in Mittelamerika.",
      distribution: "Amazonas / Südamerika",
      unique_feature: "Cremiges, vanillig-karamelliges Fruchtfleisch",
      size_label: "mittel",
      fruit_size_cm_min: 4,
      fruit_size_cm_max: 10,
    },
  },
};

export function getSamplePage(scientificName: string): SamplePage | null {
  return SAMPLE_PAGES[scientificName] ?? null;
}

function fillArray<T>(current: T[] | null | undefined, fallback: T[]): T[] {
  return current && current.length > 0 ? current : fallback;
}

function fillText(current: string | null | undefined, fallback: string): string {
  return current?.trim() ? current : fallback;
}

function fillNumber(
  current: number | null | undefined,
  fallback: number,
): number {
  return current == null ? fallback : current;
}

export function applySamplePageOverlay(
  data: SpeciesSteckbrief,
  locale = "de",
): SpeciesSteckbrief {
  const sample = getSamplePage(data.species.scientific_name);
  if (!sample) return data;
  const useGermanSample = locale === "de";

  const hasVernacular = data.vernacular_names.some(
    (name) => name.name.toLowerCase() === sample.vernacularDe.toLowerCase(),
  );
  const vernacular: VernacularName[] =
    !useGermanSample || hasVernacular
      ? data.vernacular_names
      : [
          {
            id: `sample-vn-${data.species.id}`,
            species_id: data.species.id,
            name: sample.vernacularDe,
            language_code: "de",
            is_preferred: true,
          },
          ...data.vernacular_names,
        ];

  const profile: SpeciesProfile = {
    ...data.profile,
    colors: fillArray(data.profile.colors, sample.profile.colors),
    tastes: fillArray(data.profile.tastes, sample.profile.tastes),
    uses: fillArray(
      data.profile.uses.filter((use) => use !== "human_food"),
      sample.profile.uses,
    ),
    growth_forms: fillArray(data.profile.growth_forms, sample.profile.growth_forms),
    usda_hardiness_zones: fillArray(
      data.profile.usda_hardiness_zones,
      sample.profile.usda_hardiness_zones,
    ),
    shelf_life_days_min: fillNumber(
      data.profile.shelf_life_days_min,
      sample.profile.shelf_life_days_min ?? 3,
    ),
    shelf_life_days_max: fillNumber(
      data.profile.shelf_life_days_max,
      sample.profile.shelf_life_days_max ?? 7,
    ),
    storage_notes: fillText(data.profile.storage_notes, sample.profile.storage_notes ?? ""),
    where_to_find: fillText(data.profile.where_to_find, sample.profile.where_to_find ?? ""),
    distribution: fillText(data.profile.distribution, sample.origin),
    unique_feature: fillText(
      data.profile.unique_feature,
      sample.profile.unique_feature ?? sample.tastingNote,
    ),
    size_label: fillText(data.profile.size_label, sample.profile.size_label ?? ""),
    fruit_size_cm_min: fillNumber(
      data.profile.fruit_size_cm_min,
      sample.profile.fruit_size_cm_min ?? 4,
    ),
    fruit_size_cm_max: fillNumber(
      data.profile.fruit_size_cm_max,
      sample.profile.fruit_size_cm_max ?? 10,
    ),
    data_tier: 1,
    review_status: "reviewed",
  };

  return {
    ...data,
    family: {
      ...data.family,
      name_de: data.family.name_de || sample.familyNameDe,
    },
    species: {
      ...data.species,
      description: fillText(data.species.description, sample.description),
    },
    vernacular_names: vernacular,
    profile,
  };
}
