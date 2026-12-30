/**
 * Typen und Demo-Daten — abgestimmt auf
 * supabase/migrations/001_fruitimap_schema.sql
 */

export type GrowthForm = "tree" | "shrub" | "climber" | "creeper";
export type RarityLevel = "rare" | "uncommon" | "common" | "abundant";
export type SpeciesRegionRelation =
  | "native"
  | "introduced"
  | "cultivated"
  | "where_found"
  | "distribution";

export type Family = {
  id: string;
  scientific_name: string;
  name_de: string | null;
  name_en: string | null;
};

export type Genus = {
  id: string;
  family_id: string;
  scientific_name: string;
  name_de: string | null;
};

export type Species = {
  id: string;
  genus_id: string;
  scientific_name: string;
  authorship: string | null;
  rank: string;
  is_accepted: boolean;
  description: string | null;
};

export type VernacularName = {
  id: string;
  species_id: string;
  name: string;
  language_code: string;
  is_preferred: boolean;
};

export type TaxonomicSynonym = {
  id: string;
  species_id: string;
  synonym_name: string;
  synonym_type: string;
};

export type Region = {
  id: string;
  parent_id: string | null;
  region_type: "continent" | "country" | "area";
  name: string;
  name_de: string | null;
  iso_code: string | null;
};

export type SpeciesRegion = {
  id: string;
  species_id: string;
  region_id: string;
  relation: SpeciesRegionRelation;
  notes: string | null;
  region?: Region;
};

export type SpeciesProfile = {
  species_id: string;
  where_to_find: string | null;
  distribution: string | null;
  usda_hardiness_zones: number[];
  growth_forms: GrowthForm[];
  colors: string[];
  size_label: string | null;
  fruit_size_cm_min: number | null;
  fruit_size_cm_max: number | null;
  plant_height_m_min: number | null;
  plant_height_m_max: number | null;
  tastes: string[];
  uses: string[];
  used_parts: string[];
  shelf_life_days_min: number | null;
  shelf_life_days_max: number | null;
  storage_notes: string | null;
  seed_count_min: number | null;
  seed_count_max: number | null;
  seed_count_notes: string | null;
  rarity: RarityLevel | null;
  unique_feature: string | null;
  related_species_ids: string[];
  data_tier?: 1 | 2;
  review_status?: "reviewed" | "needs_review";
  /** Sammler-/Kultur-Felder (optional — anzeigen wenn vorhanden) */
  years_to_fruit?: number | null;
  self_fertile?: boolean | null;
  seed_type?: "recalcitrant" | "orthodox" | "intermediate" | null;
  germination_days_min?: number | null;
  germination_days_max?: number | null;
  germination_rate_pct?: number | null;
  fruiting_season?: string | null;
  fresh_rating?: number | null;
  processed_rating?: number | null;
  best_use?: string | null;
  prep_tip?: string | null;
  flavor_notes?: string | null;
  pairings_notes?: string | null;
  pollination_notes?: string | null;
  care_notes?: string | null;
  fruit_summary?: string | null;
  usage_and_warnings?: string | null;
  harvest_path?: string | null;
  care_and_habitat?: string | null;
  accordion_meta?: unknown;
};

export type SpeciesMedia = {
  id: string;
  species_id: string;
  media_type: string;
  url: string;
  caption: string | null;
  is_primary: boolean;
  is_cover?: boolean;
  source_name?: string | null;
  source?: string | null;
  external_id?: string | null;
  license?: string | null;
  attribution?: string | null;
  taxon_id?: string | null;
  needs_review?: boolean;
};

/** Aggregierte Steckbrief-Ansicht (Join über Schema-Tabellen). */
export type SpeciesSteckbrief = {
  species: Species;
  family: Family;
  genus: Genus;
  vernacular_names: VernacularName[];
  synonyms: TaxonomicSynonym[];
  profile: SpeciesProfile;
  regions: SpeciesRegion[];
  media: SpeciesMedia[];
  related: { id: string; scientific_name: string }[];
  bookPlate?: {
    mediaId: string | null;
    url: string | null;
    license: string | null;
    attribution: string | null;
    groupColorHex: string;
    isBookmarkedDogEar: boolean;
  } | null;
};

export const GROWTH_FORM_LABELS: Record<GrowthForm, string> = {
  tree: "Baum",
  shrub: "Busch",
  climber: "Kletterpflanze",
  creeper: "Kriechpflanze",
};

export const RARITY_LABELS: Record<RarityLevel, string> = {
  rare: "selten",
  uncommon: "selten–mäßig",
  common: "häufig",
  abundant: "sehr häufig",
};

export const TASTE_LABELS: Record<string, string> = {
  sweet: "süß",
  sour: "sauer",
  bitter: "bitter",
  aromatic: "aromatisch",
  mild: "mild",
};

const FAMILY_ROSACEAE: Family = {
  id: "fam-rosaceae",
  scientific_name: "Rosaceae",
  name_de: "Rosengewächse",
  name_en: "Rose family",
};

const FAMILY_MORACEAE: Family = {
  id: "fam-moraceae",
  scientific_name: "Moraceae",
  name_de: "Maulbeergewächse",
  name_en: "Mulberry family",
};

const GENUS_MALUS: Genus = {
  id: "gen-malus",
  family_id: FAMILY_ROSACEAE.id,
  scientific_name: "Malus",
  name_de: "Apfel",
};

const GENUS_PYRUS: Genus = {
  id: "gen-pyrus",
  family_id: FAMILY_ROSACEAE.id,
  scientific_name: "Pyrus",
  name_de: "Birne",
};

const GENUS_FICUS: Genus = {
  id: "gen-ficus",
  family_id: FAMILY_MORACEAE.id,
  scientific_name: "Ficus",
  name_de: "Feigen",
};

export const DEMO_STECKBRIEFE: SpeciesSteckbrief[] = [
  {
    species: {
      id: "sp-malus-domestica",
      genus_id: GENUS_MALUS.id,
      scientific_name: "Malus domestica",
      authorship: "Borkh.",
      rank: "species",
      is_accepted: true,
      description:
        "Kulturapfel — weit verbreitete Obstfrucht mit vielen Sorten, typisch für Streuobst und Gärten.",
    },
    family: FAMILY_ROSACEAE,
    genus: GENUS_MALUS,
    vernacular_names: [
      {
        id: "vn-1",
        species_id: "sp-malus-domestica",
        name: "Kulturapfel",
        language_code: "de",
        is_preferred: true,
      },
      {
        id: "vn-2",
        species_id: "sp-malus-domestica",
        name: "Apple",
        language_code: "en",
        is_preferred: false,
      },
    ],
    synonyms: [
      {
        id: "syn-1",
        species_id: "sp-malus-domestica",
        synonym_name: "Pyrus malus",
        synonym_type: "heterotypic",
      },
    ],
    profile: {
      species_id: "sp-malus-domestica",
      where_to_find: "Streuobstwiesen, Hausgärten, Plantagen",
      distribution: "Weltweit kultiviert; Ursprung Zentralasien",
      usda_hardiness_zones: [4, 5, 6, 7, 8],
      growth_forms: ["tree"],
      colors: ["rot", "gelb", "grün"],
      size_label: "mittel",
      fruit_size_cm_min: 5,
      fruit_size_cm_max: 10,
      plant_height_m_min: 2,
      plant_height_m_max: 8,
      tastes: ["sweet", "sour", "aromatic"],
      uses: ["frisch", "Saft", "Most", "Backen"],
      used_parts: ["fruit"],
      shelf_life_days_min: 14,
      shelf_life_days_max: 180,
      storage_notes: "Kühl und luftig lagern; Sorten stark unterschiedlich",
      seed_count_min: 4,
      seed_count_max: 10,
      seed_count_notes: null,
      rarity: "common",
      unique_feature: "Tausende Sorten mit extrem breitem Geschmacksspektrum",
      related_species_ids: ["sp-pyrus-communis"],
      years_to_fruit: 4,
      self_fertile: false,
      seed_type: "orthodox",
      germination_days_min: 60,
      germination_days_max: 120,
      germination_rate_pct: 55,
      fruiting_season: "August–Oktober",
    },
    regions: [
      {
        id: "sr-1",
        species_id: "sp-malus-domestica",
        region_id: "reg-eu",
        relation: "cultivated",
        notes: null,
        region: {
          id: "reg-eu",
          parent_id: null,
          region_type: "continent",
          name: "Europe",
          name_de: "Europa",
          iso_code: null,
        },
      },
      {
        id: "sr-2",
        species_id: "sp-malus-domestica",
        region_id: "reg-de",
        relation: "cultivated",
        notes: null,
        region: {
          id: "reg-de",
          parent_id: "reg-eu",
          region_type: "country",
          name: "Germany",
          name_de: "Deutschland",
          iso_code: "DE",
        },
      },
    ],
    media: [],
    related: [{ id: "sp-pyrus-communis", scientific_name: "Pyrus communis" }],
  },
  {
    species: {
      id: "sp-pyrus-communis",
      genus_id: GENUS_PYRUS.id,
      scientific_name: "Pyrus communis",
      authorship: "L.",
      rank: "species",
      is_accepted: true,
      description:
        "Kulturbirne — nahe Verwandte des Apfels in den Rosengewächsen, oft butterweich und aromatisch.",
    },
    family: FAMILY_ROSACEAE,
    genus: GENUS_PYRUS,
    vernacular_names: [
      {
        id: "vn-4",
        species_id: "sp-pyrus-communis",
        name: "Kulturbirne",
        language_code: "de",
        is_preferred: true,
      },
    ],
    synonyms: [],
    profile: {
      species_id: "sp-pyrus-communis",
      where_to_find: "Obstgärten, Streuobst, Hausgärten",
      distribution: "Europa bis Westasien, weltweit kultiviert",
      usda_hardiness_zones: [4, 5, 6, 7, 8],
      growth_forms: ["tree"],
      colors: ["gelb", "grün", "braun"],
      size_label: "mittel",
      fruit_size_cm_min: 5,
      fruit_size_cm_max: 12,
      plant_height_m_min: 3,
      plant_height_m_max: 10,
      tastes: ["sweet", "aromatic", "mild"],
      uses: ["frisch", "Kompott", "Backen", "Dörren"],
      used_parts: ["fruit"],
      shelf_life_days_min: 5,
      shelf_life_days_max: 40,
      storage_notes: "Nachreifend; kühl lagern",
      seed_count_min: 2,
      seed_count_max: 10,
      seed_count_notes: null,
      rarity: "common",
      unique_feature: "Steinzellen (Steinzellen) im Fruchtfleisch vieler Sorten",
      related_species_ids: ["sp-malus-domestica"],
    },
    regions: [
      {
        id: "sr-4",
        species_id: "sp-pyrus-communis",
        region_id: "reg-eu",
        relation: "cultivated",
        notes: null,
        region: {
          id: "reg-eu",
          parent_id: null,
          region_type: "continent",
          name: "Europe",
          name_de: "Europa",
          iso_code: null,
        },
      },
    ],
    media: [],
    related: [{ id: "sp-malus-domestica", scientific_name: "Malus domestica" }],
  },
  {
    species: {
      id: "sp-ficus-carica",
      genus_id: GENUS_FICUS.id,
      scientific_name: "Ficus carica",
      authorship: "L.",
      rank: "species",
      is_accepted: true,
      description:
        "Echte Feige — mediterrane Frucht mit weichem Fruchtfleisch und feinen Körnern.",
    },
    family: FAMILY_MORACEAE,
    genus: GENUS_FICUS,
    vernacular_names: [
      {
        id: "vn-3",
        species_id: "sp-ficus-carica",
        name: "Echte Feige",
        language_code: "de",
        is_preferred: true,
      },
    ],
    synonyms: [],
    profile: {
      species_id: "sp-ficus-carica",
      where_to_find: "Mediterrane Gärten, sonnige Hauswände",
      distribution: "Mittelmeergebiet, weltweit in warmen Zonen kultiviert",
      usda_hardiness_zones: [7, 8, 9, 10],
      growth_forms: ["tree", "shrub"],
      colors: ["violett", "grün"],
      size_label: "klein–mittel",
      fruit_size_cm_min: 3,
      fruit_size_cm_max: 7,
      plant_height_m_min: 2,
      plant_height_m_max: 6,
      tastes: ["sweet", "mild"],
      uses: ["frisch", "trocken", "Konfitüre"],
      used_parts: ["fruit"],
      shelf_life_days_min: 2,
      shelf_life_days_max: 5,
      storage_notes: "Frisch sehr kurzlebig; getrocknet lange haltbar",
      seed_count_min: null,
      seed_count_max: null,
      seed_count_notes: "Viele feine Achänen im Fruchtfleisch",
      rarity: "common",
      unique_feature: "Samenmantel/Fruchtverband (Sykonium) statt klassischer Beere",
      related_species_ids: [],
    },
    regions: [
      {
        id: "sr-3",
        species_id: "sp-ficus-carica",
        region_id: "reg-med",
        relation: "native",
        notes: null,
        region: {
          id: "reg-med",
          parent_id: null,
          region_type: "area",
          name: "Mediterranean",
          name_de: "Mittelmeer",
          iso_code: null,
        },
      },
    ],
    media: [],
    related: [],
  },
];

export function getSteckbriefById(id: string): SpeciesSteckbrief | undefined {
  return DEMO_STECKBRIEFE.find((item) => item.species.id === id);
}

export function listSteckbriefe(): SpeciesSteckbrief[] {
  return DEMO_STECKBRIEFE;
}
