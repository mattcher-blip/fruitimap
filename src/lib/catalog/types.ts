import type { FoodScope } from "./scope";
import type { SearchState } from "@/lib/filters";
import type { BookSortMode } from "@/lib/book-sort";
import type {
  DataTier,
  MatchKind,
  MissingTrait,
  ReviewStatus,
} from "@/lib/data-tiers";
import type {
  GrowthForm,
  RarityLevel,
  SpeciesSteckbrief,
} from "@/lib/species";

export type SpeciesListItem = {
  id: string;
  scientificName: string;
  authorship: string | null;
  description: string | null;
  family: string;
  genus: string;
  usedParts: string[];
  growthForms: GrowthForm[];
  rarity: RarityLevel | null;
  distribution: string | null;
  colors: string[];
  dataTier: DataTier;
  reviewStatus: ReviewStatus;
  hasPhoto: boolean;
  photoUrl: string | null;
  photoFullUrl?: string | null;
  photoLicense: string | null;
  photoAttribution: string | null;
  photoNeedsReview?: boolean;
  photoMediaId?: string | null;
  groupColorHex?: string | null;
  isBookmarkedDogEar?: boolean;
  vernacularName?: string | null;
  tastes?: string[];
  freshRating?: number | null;
  processedRating?: number | null;
  missingTraits: MissingTrait[];
  matchKind?: MatchKind;
};

export type TraitCoverage = {
  total: number;
  withColor: number;
  withTaste: number;
  withUsda: number;
  withShelfLife: number;
  withPhoto: number;
  tier1: number;
  needsReview: number;
};

export type CatalogSearchParams = {
  scope: FoodScope;
  search: SearchState;
  page?: number;
  pageSize?: number;
  sort?: BookSortMode;
  language?: string;
  locale?: string;
};

export type CatalogSearchResult = {
  items: SpeciesListItem[];
  total: number;
  page: number;
  pageSize: number;
  scope: FoodScope;
  source: "supabase" | "demo";
  coverage?: TraitCoverage;
  unreviewedIncluded?: number;
};

export type ScopeCounts = {
  fruits: number;
  all: number;
  source: "supabase" | "demo" | "error";
  /** Temporär: genaue Fehlermeldung für Vercel-Debugging */
  error?: string;
  env?: {
    urlSource: string | null;
    keySource: string | null;
    keyKind: string | null;
    hasSupabaseUrl: boolean;
    hasServiceRoleKey: boolean;
    hasSecretKey: boolean;
    hasAnonKey: boolean;
    hasPublishableKey: boolean;
  };
};

export type CatalogSpot = {
  id: string;
  speciesId: string;
  speciesName: string;
  label: string;
  coords: { lat: number; lng: number };
  visibility: "public" | "private";
  observedAt: string;
  notes?: string;
  continent?: string;
  country?: string;
  relation?: string;
};

export type CatalogSpotResult = {
  spots: CatalogSpot[];
  total: number;
  scope: FoodScope;
  source: "supabase" | "demo";
};

export type SteckbriefResult = {
  data: SpeciesSteckbrief | null;
  source: "supabase" | "demo";
};

export type BookLeafMeta = {
  pageNumber: number;
  pageCount: number;
  prevId: string | null;
  nextId: string | null;
};

export type BookPageRef = {
  speciesId: string;
  scientificName: string;
  pageNumber: number;
  pageCount: number;
  hasPhoto: boolean;
  photoUrl: string | null;
  photoFullUrl?: string | null;
  photoLicense: string | null;
  photoAttribution: string | null;
  photoNeedsReview?: boolean;
  kind?: "species" | "genus-outlook";
  genus?: string;
};

export type GenusOutlookPayload = {
  genus: string;
  family: string | null;
  presentCount: number;
  acceptedCountKew: number;
  missingSpecies: string[];
  note: string;
  title: string;
};

export type BookLeafMetaResult = BookLeafMeta & {
  coverage?: TraitCoverage;
  source: "supabase" | "demo";
  outlook?: GenusOutlookPayload;
};

export type BookStreamResult = {
  ids: string[];
  total: number;
  scope: FoodScope;
  source: "supabase" | "demo";
  coverage?: TraitCoverage;
};

export type VernacularSuggestHit = {
  species_id: string;
  scientific_name: string;
  genus: string;
  matched_vernacular_name: string;
  language_code: string;
  is_preferred: boolean;
  photoUrl: string | null;
  family?: string | null;
  kind?: "species" | "genus";
};

export type VernacularSuggestResult = {
  query: string;
  items: VernacularSuggestHit[];
  total: number;
  limit: number;
  source: "supabase" | "demo";
};
