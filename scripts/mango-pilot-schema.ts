export const MANGO_PILOT_SCHEMA = "fruitimap.book-pilot.mango.v1" as const;

export const MANGO_PILOT_JSON = "build/book-pilot/mango.json";
export const MANGO_PILOT_OUT = "build/book-pilot/out";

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
} as const;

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

export type MangoImageAsset = {
  id: string;
  url: string;
  caption: string | null;
  alt: string | null;
  license: string | null;
  attribution: string | null;
  source: string | null;
  role: "fruit" | "cut" | "seed" | "cultivar";
};

export type MangoOriginMapSlot = {
  native: string[];
  cultivated: string[];
  summary: string | null;
};

export type MangoCultivarThumb = {
  id: string;
  name: string;
  image: MangoImageAsset | null;
};

export type MangoPilotSlots = {
  hero_fruit: MangoImageAsset | null;
  cross_section: MangoImageAsset | null;
  seed: MangoImageAsset | null;
  culinary_3: [MangoImageAsset | null, MangoImageAsset | null, MangoImageAsset | null];
  origin_map: MangoOriginMapSlot;
  cultivar_thumbs: MangoCultivarThumb[];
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
  rejectedMedia: { id: string; url: string; reason: string }[];
  needsMediaRefresh: boolean;
};

export type MangoRenderTarget = {
  kind: "pdf" | "webp";
  path: string;
};

export type MangoRenderResult = {
  ok: boolean;
  status: "scaffold" | "ready";
  source: string;
  outDir: string;
  targets: MangoRenderTarget[];
  message: string;
};
