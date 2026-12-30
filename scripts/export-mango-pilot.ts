/**
 * Exportiert den bereinigten Mango-Pilotdatensatz für Buch-PDF und App-Seiten.
 *
 *   npx tsx scripts/export-mango-pilot.ts
 *
 * Quelle: Supabase, falls URL und Key gesetzt sind. Sonst das lokale Fixture
 * scripts/fixtures/mango-pilot.source.json.
 * Medien: scripts/fixtures/mango-media-slots.json
 * Ziel: build/book-pilot/mango.json
 */

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { MANGO_SPECIES_ID } from "../src/lib/dk-cultivars";
import {
  MANGO_CUT_PLATE,
  MANGO_HERO_PLATE,
  MANGO_SEED_PLATE,
  MANGO_TREE_PLATE,
  mangoCultivarImage,
} from "../src/lib/mango-media";
import {
  MANGO_BOOK_ASSETS,
  MANGO_MEDIA_SLOTS_JSON,
  MANGO_MEDIA_SLOTS_SCHEMA,
  MANGO_PENDING_ASSET,
  MANGO_PILOT_JSON,
  MANGO_PILOT_SCHEMA,
  MANGO_TEXT_LIMITS,
  MANGO_VERIFIED_ASSET,
  type MangoCultivarThumb,
  type MangoEditorialNote,
  type MangoMediaSlotsFixture,
  type MangoPilotExport,
  type MangoSlotAsset,
} from "./mango-pilot-schema";

const FIXTURE_PATH = "scripts/fixtures/mango-pilot.source.json";
const BLOSSOM_PHOTO_ID = "30269758";
const USDA_FALLBACK =
  "Frostempfindlich; gedeiht in warmen, geschützten Lagen.";
const SEED_COUNT_FALLBACK =
  "Ein großer, flacher Steinkern. Der Kern ist nicht zum Verzehr geeignet.";
const GROWTH_LABELS: Record<string, string> = {
  tree: "Baum",
  shrub: "Strauch",
  herb: "Kraut",
  vine: "Kletterpflanze",
  palm: "Palme",
};
const USE_LABELS: Record<string, string> = {
  human_food: "Nahrung",
};
const BLOSSOM_RE =
  /\b(blossom|flower|inflorescence|herbarium|blüte|bluete|rispe|blütenstand)\b/i;
const DIRT_RE =
  /\b(dirt|soil|mud|dreck|schmutz|rotten|mold|mould|schimmel|faul)\b/i;
const FOLIAGE_AUDIT = new Set(["flower", "foliage_branch", "herbarium_sheet"]);

type SourceMedia = {
  id: string;
  url: string;
  caption: string | null;
  alt_text?: string | null;
  media_type: string;
  audit_category?: string | null;
  fruit_score?: number | null;
  license?: string | null;
  attribution?: string | null;
  source_name?: string | null;
  source?: string | null;
};

type SourceRegion = {
  name: string;
  relation: string;
  regionType: string;
};

type SourceBundle = {
  species: { id: string; scientificName: string; commonName: string };
  profile: {
    flavor_notes: string | null;
    best_use: string | null;
    prep_tip: string | null;
    pairings_notes: string | null;
    care_notes: string | null;
    seed_count_notes: string | null;
    distribution: string | null;
    growth_forms: string[];
    uses: string[];
    usda_hardiness_zones: number[];
    needs_media_refresh?: boolean;
  };
  regions: SourceRegion[];
  media: SourceMedia[];
};

function loadEnvFiles() {
  for (const name of [".env.local", ".env"]) {
    const file = resolve(process.cwd(), name);
    if (!existsSync(file)) continue;
    for (const raw of readFileSync(file, "utf8").split(/\r?\n/)) {
      const line = raw.trim();
      if (!line || line.startsWith("#")) continue;
      const eq = line.indexOf("=");
      if (eq <= 0) continue;
      const key = line.slice(0, eq).trim();
      let value = line.slice(eq + 1).trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      if (!process.env[key]) process.env[key] = value;
    }
  }
}

function envValue(names: string[]): string | null {
  for (const name of names) {
    const value = process.env[name]?.trim();
    if (value) return value;
  }
  return null;
}

function clampText(value: string | null | undefined, limit: number): string | null {
  const text = value?.replace(/\s+/g, " ").trim() ?? "";
  if (!text) return null;
  if (text.length <= limit) return text;
  const window = text.slice(0, limit);
  const sentence = Math.max(
    window.lastIndexOf(". "),
    window.lastIndexOf("! "),
    window.lastIndexOf("? "),
  );
  if (sentence >= Math.floor(limit * 0.45)) {
    return window.slice(0, sentence + 1).trim();
  }
  const space = window.lastIndexOf(" ");
  return (space > 0 ? window.slice(0, space) : window).trim();
}

function firstSentence(value: string | null): string | null {
  if (!value) return null;
  return value.split(/(?<=[.!?])\s+/)[0]?.trim() || value;
}

function sentences(value: string | null, count: number): string | null {
  if (!value) return null;
  return value
    .split(/(?<=[.!?])\s+/)
    .slice(0, count)
    .join(" ")
    .trim();
}

function remainderAfterFirst(value: string | null): string | null {
  if (!value) return null;
  return value.split(/(?<=[.!?])\s+/)[1]?.trim() || null;
}

function labeledList(
  values: string[],
  labels: Record<string, string>,
  fallback: string,
): string {
  const mapped = values.map((value) => labels[value] ?? value).filter(Boolean);
  return mapped.join(", ") || fallback;
}

function sentenceMatch(value: string | null, pattern: RegExp): string | null {
  if (!value) return null;
  return value.split(/(?<=[.!?])\s+/).find((part) => pattern.test(part)) ?? null;
}

function mediaText(item: SourceMedia): string {
  return [item.caption, item.alt_text, item.url, item.audit_category]
    .filter(Boolean)
    .join(" ");
}

function rejectReason(item: SourceMedia): string | null {
  const category = item.audit_category?.trim() ?? "";
  const text = mediaText(item);
  if (
    item.url.includes(BLOSSOM_PHOTO_ID) ||
    FOLIAGE_AUDIT.has(category) ||
    BLOSSOM_RE.test(text)
  ) {
    return "blossom";
  }
  if (DIRT_RE.test(text)) return "dirt";
  if (!/^https?:\/\//i.test(item.url)) return "unusable-url";
  return null;
}

function slotLooksForbidden(asset: MangoSlotAsset): boolean {
  const url = `${asset.path} ${asset.url ?? ""} ${asset.source ?? ""}`;
  const text = [asset.caption, asset.alt, url].filter(Boolean).join(" ");
  return (
    url.includes(BLOSSOM_PHOTO_ID) ||
    BLOSSOM_RE.test(text) ||
    DIRT_RE.test(text)
  );
}

function publicAssetFile(publicPath: string): string {
  return resolve(process.cwd(), "public", publicPath.replace(/^\//, ""));
}

function localAssetReady(asset: MangoSlotAsset): boolean {
  return Boolean(asset.path?.startsWith(`${MANGO_BOOK_ASSETS}/`)) &&
    existsSync(publicAssetFile(asset.path));
}

function remoteFallbackUrl(value: string | null | undefined): string | null {
  const url = value?.trim() ?? "";
  if (!/^https?:\/\//i.test(url)) return null;
  if (url.includes(BLOSSOM_PHOTO_ID) || BLOSSOM_RE.test(url) || DIRT_RE.test(url)) {
    return null;
  }
  return url;
}

function knownFallbackUrl(label: string, cultivarName?: string): string | null {
  if (label === "hero_fruit" || label === "culinary_raw") return MANGO_HERO_PLATE.url;
  if (label === "cross_section" || label === "culinary_dish") return MANGO_CUT_PLATE.url;
  if (label === "seed") return MANGO_SEED_PLATE.url;
  if (label === "culinary_prep") return MANGO_TREE_PLATE.url;
  if (cultivarName) return mangoCultivarImage(cultivarName);
  return null;
}

function normalizeSlot(
  asset: MangoSlotAsset,
  label: string,
  cultivarName?: string,
): MangoSlotAsset {
  if (!asset.path?.startsWith(`${MANGO_BOOK_ASSETS}/`)) {
    throw new Error(`Slot ${label} braucht einen lokalen Pfad unter ${MANGO_BOOK_ASSETS}/.`);
  }
  if (slotLooksForbidden(asset)) {
    throw new Error(`Slot ${label} enthält ein unzulässiges Bild: ${asset.path}`);
  }
  const local = localAssetReady(asset);
  const remote =
    remoteFallbackUrl(asset.url) ?? remoteFallbackUrl(knownFallbackUrl(label, cultivarName));
  return {
    ...asset,
    status: local || remote ? MANGO_VERIFIED_ASSET : MANGO_PENDING_ASSET,
    url: local ? asset.path : remote,
    caption: clampText(asset.caption, MANGO_TEXT_LIMITS.caption),
    alt: clampText(asset.alt ?? asset.caption, MANGO_TEXT_LIMITS.caption),
    attribution: clampText(asset.attribution, MANGO_TEXT_LIMITS.credit),
  };
}

function normalizeCultivar(thumb: MangoCultivarThumb): MangoCultivarThumb {
  const name = clampText(thumb.name, MANGO_TEXT_LIMITS.cultivarName) ?? thumb.name;
  const fallbackPath = `${MANGO_BOOK_ASSETS}/cultivar_${thumb.id.replace(/^mango-/, "")}.webp`;
  const image = normalizeSlot(
    thumb.image ?? {
      id: `${thumb.id}-thumb`,
      status: MANGO_PENDING_ASSET,
      path: fallbackPath,
      url: null,
      caption: name,
      alt: name,
      license: null,
      attribution: null,
      source: null,
      role: "cultivar",
    },
    `cultivar:${thumb.id}`,
    name,
  );
  return {
    id: thumb.id,
    name,
    status: image.status,
    image,
  };
}

function readFixture(): SourceBundle {
  const file = resolve(process.cwd(), FIXTURE_PATH);
  return JSON.parse(readFileSync(file, "utf8")) as SourceBundle;
}

function readMediaSlots(): MangoMediaSlotsFixture {
  const file = resolve(process.cwd(), MANGO_MEDIA_SLOTS_JSON);
  if (!existsSync(file)) {
    throw new Error(`Medien-Slots fehlen: ${MANGO_MEDIA_SLOTS_JSON}`);
  }
  const fixture = JSON.parse(readFileSync(file, "utf8")) as MangoMediaSlotsFixture;
  if (fixture.schema !== MANGO_MEDIA_SLOTS_SCHEMA) {
    throw new Error(`Unerwartetes Slot-Schema: ${fixture.schema}`);
  }
  if (fixture.species.id !== MANGO_SPECIES_ID) {
    throw new Error("Medien-Slots gehören nicht zu Mangifera indica.");
  }
  return fixture;
}

function usdaLabel(zones: number[]): string | null {
  if (!zones.length) return null;
  const min = Math.min(...zones);
  const max = Math.max(...zones);
  return min === max ? `USDA ${min}` : `USDA ${min}–${max}`;
}

function editorialNotes(bundle: SourceBundle): {
  usda: string;
  seedNote: string;
  notes: MangoEditorialNote[];
} {
  const zones = bundle.profile.usda_hardiness_zones;
  const usdaFromSource = usdaLabel(zones);
  const usda = clampText(usdaFromSource ?? USDA_FALLBACK, MANGO_TEXT_LIMITS.usda) ?? USDA_FALLBACK;
  const seedFromSource = bundle.profile.seed_count_notes?.trim() || null;
  const seedNote =
    clampText(seedFromSource ?? SEED_COUNT_FALLBACK, MANGO_TEXT_LIMITS.seedNote) ??
    SEED_COUNT_FALLBACK;
  return {
    usda,
    seedNote,
    notes: [
      {
        field: "usda_hardiness_zones",
        status: usdaFromSource ? "source" : "fallback",
        text: usda,
      },
      {
        field: "seed_count_notes",
        status: seedFromSource ? "source" : "fallback",
        text: seedNote,
      },
    ],
  };
}

async function readSupabase(sb: SupabaseClient): Promise<SourceBundle> {
  const species = await sb
    .from("species")
    .select("id, scientific_name")
    .eq("id", MANGO_SPECIES_ID)
    .maybeSingle();
  if (species.error) throw species.error;
  if (!species.data) throw new Error("Mangifera indica fehlt in species.");

  const profile = await sb
    .from("species_profiles")
    .select(
      "flavor_notes, best_use, prep_tip, pairings_notes, care_notes, seed_count_notes, distribution, growth_forms, uses, usda_hardiness_zones, needs_media_refresh",
    )
    .eq("species_id", MANGO_SPECIES_ID)
    .maybeSingle();
  if (profile.error) throw profile.error;
  if (!profile.data) throw new Error("Mango-Profil fehlt.");

  const media = await sb
    .from("species_media")
    .select("id, url, caption, alt_text, media_type, license, attribution, source_name, source")
    .eq("species_id", MANGO_SPECIES_ID);
  if (media.error) throw media.error;

  const ids = (media.data ?? []).map((row) => row.id);
  const audit = ids.length
    ? await sb
        .from("species_media_audit")
        .select("media_id, category, fruit_score")
        .in("media_id", ids)
    : { data: [], error: null };
  if (audit.error) throw audit.error;
  const auditById = new Map(
    (audit.data ?? []).map((row) => [row.media_id as string, row]),
  );

  const regions = await sb
    .from("species_regions")
    .select("relation, regions(name, name_de, region_type)")
    .eq("species_id", MANGO_SPECIES_ID);
  if (regions.error) throw regions.error;

  return {
    species: {
      id: species.data.id,
      scientificName: species.data.scientific_name,
      commonName: "Mango",
    },
    profile: {
      flavor_notes: profile.data.flavor_notes,
      best_use: profile.data.best_use,
      prep_tip: profile.data.prep_tip,
      pairings_notes: profile.data.pairings_notes,
      care_notes: profile.data.care_notes,
      seed_count_notes: profile.data.seed_count_notes,
      distribution: profile.data.distribution,
      growth_forms: profile.data.growth_forms ?? [],
      uses: profile.data.uses ?? [],
      usda_hardiness_zones: profile.data.usda_hardiness_zones ?? [],
      needs_media_refresh: Boolean(profile.data.needs_media_refresh),
    },
    regions: (regions.data ?? []).flatMap((row) => {
      const region = Array.isArray(row.regions) ? row.regions[0] : row.regions;
      if (!region || region.region_type === "continent") return [];
      return [
        {
          name: region.name_de || region.name,
          relation: row.relation,
          regionType: region.region_type,
        },
      ];
    }),
    media: (media.data ?? []).map((row) => {
      const scored = auditById.get(row.id);
      return {
        id: row.id,
        url: row.url,
        caption: row.caption,
        alt_text: row.alt_text,
        media_type: row.media_type,
        audit_category: (scored?.category as string | null) ?? null,
        fruit_score:
          typeof scored?.fruit_score === "number" ? scored.fruit_score : null,
        license: row.license,
        attribution: row.attribution,
        source_name: row.source_name,
        source: row.source,
      };
    }),
  };
}

function buildExport(
  bundle: SourceBundle,
  source: "supabase" | "fixture",
  mediaSlots: MangoMediaSlotsFixture,
): MangoPilotExport {
  const rejectedMedia = bundle.media.flatMap((item) => {
    const reason = rejectReason(item);
    return reason ? [{ id: item.id, url: item.url, reason }] : [];
  });

  const hero = normalizeSlot(mediaSlots.slots.hero_fruit, "hero_fruit");
  const cut = normalizeSlot(mediaSlots.slots.cross_section, "cross_section");
  const seed = normalizeSlot(mediaSlots.slots.seed, "seed");
  const culinaryRaw = normalizeSlot(mediaSlots.slots.culinary_raw, "culinary_raw");
  const culinaryPrep = normalizeSlot(mediaSlots.slots.culinary_prep, "culinary_prep");
  const culinaryDish = normalizeSlot(mediaSlots.slots.culinary_dish, "culinary_dish");
  const culinary = [culinaryRaw, culinaryPrep, culinaryDish] as MangoPilotExport["slots"]["culinary_3"];
  const originMapAsset = normalizeSlot(mediaSlots.slots.origin_map, "origin_map");
  const cultivarThumbs = mediaSlots.slots.cultivar_thumbs.map(normalizeCultivar);

  const flavor = bundle.profile.flavor_notes;
  const bestUse = bundle.profile.best_use;
  const native = bundle.regions
    .filter((region) => region.relation === "native")
    .map((region) => region.name);
  const cultivated = bundle.regions
    .filter((region) => region.relation !== "native")
    .map((region) => region.name);
  const origin =
    native.length > 0
      ? `Heimisch in ${native.join(", ")}.`
      : firstSentence(bundle.profile.distribution);
  const editorial = editorialNotes(bundle);

  const slots = {
    hero_fruit: hero,
    cross_section: cut,
    seed,
    culinary_raw: culinaryRaw,
    culinary_prep: culinaryPrep,
    culinary_dish: culinaryDish,
    culinary_3: culinary,
    origin_map: {
      native,
      cultivated,
      summary: clampText(origin, MANGO_TEXT_LIMITS.origin),
      asset: originMapAsset,
    },
    cultivar_thumbs: cultivarThumbs,
  };

  const pages: MangoPilotExport["pages"] = [
    {
      role: "hero",
      title: "Mango",
      slots: ["hero_fruit"],
      text: {
        latin: clampText(bundle.species.scientificName, MANGO_TEXT_LIMITS.latin),
        hook: clampText(firstSentence(flavor), MANGO_TEXT_LIMITS.hook),
        overview: clampText(remainderAfterFirst(flavor), MANGO_TEXT_LIMITS.overview),
        origin: clampText(origin, MANGO_TEXT_LIMITS.origin),
        culinary: clampText(firstSentence(bestUse), MANGO_TEXT_LIMITS.culinary),
        growth: clampText(
          labeledList(bundle.profile.growth_forms, GROWTH_LABELS, "Baum"),
          MANGO_TEXT_LIMITS.growth,
        ),
        use: clampText(
          labeledList(bundle.profile.uses, USE_LABELS, "Nahrung"),
          MANGO_TEXT_LIMITS.use,
        ),
        usda: editorial.usda,
      },
    },
    {
      role: "field_notes",
      title: "Geschmack & Aroma",
      slots: ["hero_fruit", "cross_section", "seed"],
      text: {
        taste: clampText(sentences(flavor, 2), MANGO_TEXT_LIMITS.taste),
        cutNote: clampText(firstSentence(bundle.profile.prep_tip), MANGO_TEXT_LIMITS.cutNote),
        seedNote: editorial.seedNote,
      },
    },
    {
      role: "kitchen",
      title: "Küche",
      slots: ["culinary_3"],
      text: {
        raw: clampText(firstSentence(bestUse), MANGO_TEXT_LIMITS.culinary),
        juice: clampText(
          sentenceMatch(bestUse, /saft|smoothie|juice/i) ?? firstSentence(bestUse),
          MANGO_TEXT_LIMITS.juice,
        ),
        preserve: clampText(
          sentenceMatch(bestUse, /chutney|dessert|marmel|einkochen|preserve/i) ??
            firstSentence(bestUse),
          MANGO_TEXT_LIMITS.preserve,
        ),
        prep: clampText(sentences(bundle.profile.prep_tip, 2), MANGO_TEXT_LIMITS.prep),
        pairings: clampText(
          sentences(bundle.profile.pairings_notes, 2),
          MANGO_TEXT_LIMITS.pairings,
        ),
        warning: clampText(
          sentenceMatch(flavor, /nicht essbar|nicht zum Verzehr|inedible/i) ??
            sentenceMatch(bundle.profile.prep_tip, /schale|nicht essbar/i),
          MANGO_TEXT_LIMITS.warning,
        ),
      },
    },
    {
      role: "origin",
      title: "Herkunft & Anbau",
      slots: ["origin_map"],
      text: {
        origin: clampText(origin, MANGO_TEXT_LIMITS.origin),
        garden: clampText(sentences(bundle.profile.care_notes, 2), MANGO_TEXT_LIMITS.garden),
        usda: editorial.usda,
      },
    },
    {
      role: "cultivar_board",
      title: "Sorten",
      slots: ["cultivar_thumbs"],
      text: {
        latin: clampText(bundle.species.scientificName, MANGO_TEXT_LIMITS.latin),
      },
    },
  ];

  const missingSlot =
    hero.status !== MANGO_VERIFIED_ASSET ||
    cut.status !== MANGO_VERIFIED_ASSET ||
    seed.status !== MANGO_VERIFIED_ASSET ||
    culinary.some((item) => item.status !== MANGO_VERIFIED_ASSET) ||
    originMapAsset.status !== MANGO_VERIFIED_ASSET ||
    cultivarThumbs.some((item) => item.status !== MANGO_VERIFIED_ASSET);
  return {
    schema: MANGO_PILOT_SCHEMA,
    generatedAt: new Date().toISOString(),
    source,
    species: bundle.species,
    limits: MANGO_TEXT_LIMITS,
    slots,
    pages,
    editorialNotes: editorial.notes,
    rejectedMedia,
    needsMediaRefresh: Boolean(bundle.profile.needs_media_refresh) || missingSlot,
  };
}

async function loadSource(): Promise<{
  bundle: SourceBundle;
  source: "supabase" | "fixture";
}> {
  const url = envValue(["SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_URL"]);
  const key = envValue([
    "SUPABASE_SERVICE_ROLE_KEY",
    "SUPABASE_SECRET_KEY",
    "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
    "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  ]);
  if (!url || !key) {
    return { bundle: readFixture(), source: "fixture" };
  }
  const sb = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return { bundle: await readSupabase(sb), source: "supabase" };
}

async function main() {
  loadEnvFiles();
  const { bundle, source } = await loadSource();
  const payload = buildExport(bundle, source, readMediaSlots());
  const outFile = resolve(process.cwd(), MANGO_PILOT_JSON);
  mkdirSync(dirname(outFile), { recursive: true });
  writeFileSync(outFile, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
  console.log(
    `Wrote ${MANGO_PILOT_JSON} from ${source}; pages=${payload.pages.length}; rejected=${payload.rejectedMedia.length}`,
  );
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
