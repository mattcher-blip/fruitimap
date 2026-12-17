import type { FoodScope } from "./scope";
import type { SearchState } from "@/lib/filters";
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
};

export type CatalogSearchParams = {
  scope: FoodScope;
  search: SearchState;
  page?: number;
  pageSize?: number;
};

export type CatalogSearchResult = {
  items: SpeciesListItem[];
  total: number;
  page: number;
  pageSize: number;
  scope: FoodScope;
  source: "supabase" | "demo";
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
