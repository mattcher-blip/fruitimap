export const MANGO_PILOT_SCHEMA = "fruitimap.book-pilot.mango.v1" as const;
export const MANGO_MEDIA_SLOTS_SCHEMA = "fruitimap.book-pilot.mango-media-slots.v1" as const;
export const MANGO_PENDING_BANANA = "pending_banana" as const;

export const MANGO_PILOT_JSON = "build/book-pilot/mango.json";
export const MANGO_PILOT_OUT = "build/book-pilot/out";
export const MANGO_MEDIA_SLOTS_JSON = "scripts/fixtures/mango-media-slots.json";
export const MANGO_PREVIEW_HTML = "build/book-pilot/out/mango-preview.html";

export const MANGO_TEXT_LIMITS = {
  title: 24,
  latin: 40,
  hook: 160,
  overview: 280,
  culinary: 180,
  taste: 280,
  cutNote: 160,
  seedNote: 160,
  juice: 160,
  preserve: 160,
  prep: 240,
  pairings: 240,
  warning: 140,
  origin: 220,
  garden: 240,
  cultivarName: 28,
  caption: 90,
  credit: 120,
  usda: 96,
  growth: 24,
  use: 40,
  raw: 180,
} as const;

export type MangoTextLimitKey = keyof typeof MANGO_TEXT_LIMITS;

export type MangoPageRole =
  | "hero"
  | "field_notes"
  | "kitchen"
  | "origin"
  | "cultivar_board";

export type MangoImageSlotName =
  | "hero_fruit"
  | "cross_section"
  | "seed"
  | "culinary_3"
  | "origin_map"
  | "cultivar_thumbs";

export type MangoMediaSlotName =
  | "hero_fruit"
  | "cross_section"
  | "seed"
  | "culinary_3"
  | "cultivar_thumbs";

export type MangoSlotStatus = "ready" | typeof MANGO_PENDING_BANANA;

export type MangoImageAsset = {
  id: string;
  url: string;
  caption: string | null;
  alt: string | null;
  license: string | null;
  attribution: string | null;
  source: string | null;
  role: "fruit" | "cut" | "seed" | "cultivar";
  status: MangoSlotStatus;
};

export type MangoPendingAsset = {
  id: string;
  status: typeof MANGO_PENDING_BANANA;
  url: null;
  caption: string | null;
  alt: string | null;
  license: null;
  attribution: null;
  source: null;
  role: "fruit" | "cut" | "seed" | "cultivar";
};

export type MangoSlotAsset = MangoImageAsset | MangoPendingAsset;

export type MangoOriginMapSlot = {
  native: string[];
  cultivated: string[];
  summary: string | null;
};

export type MangoCultivarThumb = {
  id: string;
  name: string;
  status: MangoSlotStatus;
  image: MangoImageAsset | null;
};

export type MangoPilotSlots = {
  hero_fruit: MangoSlotAsset;
  cross_section: MangoSlotAsset;
  seed: MangoSlotAsset;
  culinary_3: [MangoSlotAsset, MangoSlotAsset, MangoSlotAsset];
  origin_map: MangoOriginMapSlot;
  cultivar_thumbs: MangoCultivarThumb[];
};

export type MangoMediaSlotsFixture = {
  schema: typeof MANGO_MEDIA_SLOTS_SCHEMA;
  species: {
    id: string;
    scientificName: string;
    commonName: string;
  };
  slots: {
    hero_fruit: MangoSlotAsset;
    cross_section: MangoSlotAsset;
    seed: MangoSlotAsset;
    culinary_3: [MangoSlotAsset, MangoSlotAsset, MangoSlotAsset];
    cultivar_thumbs: MangoCultivarThumb[];
  };
};

export type MangoEditorialNote = {
  field: "usda_hardiness_zones" | "seed_count_notes";
  status: "source" | "fallback";
  text: string;
};

export type MangoPilotPage = {
  role: MangoPageRole;
  title: string;
  slots: MangoImageSlotName[];
  text: Record<string, string | null>;
};

export type MangoPilotExport = {
  schema: typeof MANGO_PILOT_SCHEMA;
  generatedAt: string;
  source: "supabase" | "fixture";
  species: {
    id: string;
    scientificName: string;
    commonName: string;
  };
  limits: typeof MANGO_TEXT_LIMITS;
  slots: MangoPilotSlots;
  pages: MangoPilotPage[];
  editorialNotes: MangoEditorialNote[];
  rejectedMedia: { id: string; url: string; reason: string }[];
  needsMediaRefresh: boolean;
};

export type MangoTextOverflow = {
  page: MangoPageRole | "slot";
  field: string;
  length: number;
  limit: number;
  text: string;
};

export type MangoLengthCheck = {
  ok: boolean;
  overflows: MangoTextOverflow[];
};

export type MangoRenderTarget = {
  kind: "pdf" | "webp" | "html";
  path: string;
};

export type MangoRenderResult = {
  ok: boolean;
  status: "scaffold" | "ready";
  source: string;
  outDir: string;
  preview: string;
  targets: MangoRenderTarget[];
  lengthCheck: MangoLengthCheck;
  message: string;
};
