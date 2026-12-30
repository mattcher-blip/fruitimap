/**
 * Exportiert den bereinigten Mango-Pilotdatensatz für Buch-PDF und App-Seiten.
 *
 *   npx tsx scripts/export-mango-pilot.ts
 *
 * Quelle: Supabase, falls URL und Key gesetzt sind. Sonst das lokale Fixture
 * scripts/fixtures/mango-pilot.source.json.
 * Ziel: build/book-pilot/mango.json
 */

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import {
  MANGO_CULTIVAR_PLACEHOLDERS,
} from "../src/config/dk-book-spec";
import { MANGO_SPECIES_ID } from "../src/lib/dk-cultivars";
import {
  MANGO_CUT_PLATE,
  MANGO_HERO_PLATE,
  MANGO_SEED_PLATE,
  MANGO_TREE_PLATE,
  mangoCultivarImage,
} from "../src/lib/mango-media";
import type { SpeciesMedia } from "../src/lib/species";
import {
  MANGO_PILOT_JSON,
  MANGO_PILOT_SCHEMA,
  MANGO_TEXT_LIMITS,
  type MangoImageAsset,
  type MangoPilotExport,
} from "./mango-pilot-schema";

const FIXTURE_PATH = "scripts/fixtures/mango-pilot.source.json";
const BLOSSOM_RE =
  /\b(blossom|flower|inflorescence|herbarium|blüte|bluete|rispe|blütenstand)\b/i;
const DIRT_RE =
  /\b(dirt|soil|mud|dreck|schmutz|rotten|mold|mould|schimmel|faul)\b/i;
const SEED_RE = /\b(seed|samen|kern|stone)\b/i;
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
  if (FOLIAGE_AUDIT.has(category) || BLOSSOM_RE.test(text)) return "blossom";
  if (DIRT_RE.test(text)) return "dirt";
  if (!/^https?:\/\//i.test(item.url)) return "unusable-url";
  return null;
}

function assetFromMedia(
  item: SourceMedia,
  role: MangoImageAsset["role"],
): MangoImageAsset {
  return {
    id: item.id,
    url: item.url,
    caption: clampText(item.caption, MANGO_TEXT_LIMITS.caption),
    alt: clampText(item.alt_text ?? item.caption, MANGO_TEXT_LIMITS.caption),
    license: item.license ?? null,
    attribution: clampText(item.attribution, MANGO_TEXT_LIMITS.credit),
    source: item.source ?? item.source_name ?? null,
    role,
  };
}

function assetFromPlate(
  plate: SpeciesMedia,
  role: MangoImageAsset["role"],
): MangoImageAsset {
  return {
    id: plate.id,
    url: plate.url,
    caption: clampText(plate.caption, MANGO_TEXT_LIMITS.caption),
    alt: clampText(plate.alt_text ?? plate.caption, MANGO_TEXT_LIMITS.caption),
    license: plate.license ?? null,
    attribution: clampText(plate.attribution, MANGO_TEXT_LIMITS.credit),
    source: plate.source ?? plate.source_name ?? null,
    role,
  };
}

function pickDbFruit(media: SourceMedia[]): SourceMedia | null {
  const fruit = media.filter((item) => {
    if (rejectReason(item)) return false;
    const category = item.audit_category?.trim() ?? "";
    if (category === "cut_fruit") return false;
    if (SEED_RE.test(mediaText(item)) && category !== "fruit_close_up") return false;
    return (
      category === "fruit_close_up" ||
      category === "fruit_on_tree" ||
      (item.fruit_score != null && item.fruit_score >= 60)
    );
  });
  return (
    [...fruit].sort((a, b) => (b.fruit_score ?? 0) - (a.fruit_score ?? 0))[0] ??
    null
  );
}

function pickDbCut(media: SourceMedia[]): SourceMedia | null {
  return (
    media.find(
      (item) =>
        !rejectReason(item) &&
        item.audit_category === "cut_fruit" &&
        (item.fruit_score == null || item.fruit_score >= 60),
    ) ?? null
  );
}

function pickDbSeed(media: SourceMedia[]): SourceMedia | null {
  return (
    media.find((item) => !rejectReason(item) && SEED_RE.test(mediaText(item))) ??
    null
  );
}

function readFixture(): SourceBundle {
  const file = resolve(process.cwd(), FIXTURE_PATH);
  return JSON.parse(readFileSync(file, "utf8")) as SourceBundle;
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
): MangoPilotExport {
  const rejectedMedia = bundle.media.flatMap((item) => {
    const reason = rejectReason(item);
    return reason ? [{ id: item.id, url: item.url, reason }] : [];
  });
  const usable = bundle.media.filter((item) => !rejectReason(item));
  const dbFruit = pickDbFruit(usable);
  const dbCut = pickDbCut(usable);
  const dbSeed = pickDbSeed(usable);

  const hero = dbFruit
    ? assetFromMedia(dbFruit, "fruit")
    : assetFromPlate(MANGO_HERO_PLATE, "fruit");
  const tree = assetFromPlate(MANGO_TREE_PLATE, "fruit");
  const cut = dbCut
    ? assetFromMedia(dbCut, "cut")
    : assetFromPlate(MANGO_CUT_PLATE, "cut");
  const seed = dbSeed
    ? assetFromMedia(dbSeed, "seed")
    : assetFromPlate(MANGO_SEED_PLATE, "seed");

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

  const slots = {
    hero_fruit: hero,
    cross_section: cut,
    seed,
    culinary_3: [hero, tree, cut] as MangoPilotExport["slots"]["culinary_3"],
    origin_map: {
      native,
      cultivated,
      summary: clampText(origin, MANGO_TEXT_LIMITS.origin),
    },
    cultivar_thumbs: MANGO_CULTIVAR_PLACEHOLDERS.map((cultivar) => {
      const imageUrl = cultivar.imageUrl ?? mangoCultivarImage(cultivar.name);
      return {
        id: cultivar.id,
        name: clampText(cultivar.name, MANGO_TEXT_LIMITS.cultivarName) ?? cultivar.name,
        image: imageUrl
          ? {
              id: `${cultivar.id}-thumb`,
              url: imageUrl,
              caption: clampText(cultivar.name, MANGO_TEXT_LIMITS.caption),
              alt: cultivar.name,
              license: null,
              attribution: null,
              source: "Wikimedia Commons",
              role: "cultivar" as const,
            }
          : null,
      };
    }),
  };

  const pages: MangoPilotExport["pages"] = [
    {
      role: "hero",
      title: "Mango",
      slots: ["hero_fruit"],
      text: {
        latin: clampText(bundle.species.scientificName, MANGO_TEXT_LIMITS.latin),
        hook: clampText(firstSentence(flavor), MANGO_TEXT_LIMITS.hook),
        overview: clampText(sentences(flavor, 2), MANGO_TEXT_LIMITS.overview),
        origin: clampText(origin, MANGO_TEXT_LIMITS.origin),
        culinary: clampText(firstSentence(bestUse), MANGO_TEXT_LIMITS.culinary),
        growth: bundle.profile.growth_forms.join(", ") || "tree",
        use: bundle.profile.uses.join(", ") || "human_food",
        usda: bundle.profile.usda_hardiness_zones.length
          ? bundle.profile.usda_hardiness_zones.join("–")
          : null,
      },
    },
    {
      role: "field_notes",
      title: "Geschmack & Aroma",
      slots: ["hero_fruit", "cross_section", "seed"],
      text: {
        taste: clampText(sentences(flavor, 2), MANGO_TEXT_LIMITS.taste),
        cutNote: clampText(firstSentence(bundle.profile.prep_tip), MANGO_TEXT_LIMITS.cutNote),
        seedNote: clampText(
          bundle.profile.seed_count_notes ?? sentenceMatch(flavor, /samen|kern|seed/i),
          MANGO_TEXT_LIMITS.seedNote,
        ),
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

  const missingSlot = !hero || !cut || !seed;
  return {
    schema: MANGO_PILOT_SCHEMA,
    generatedAt: new Date().toISOString(),
    source,
    species: bundle.species,
    limits: MANGO_TEXT_LIMITS,
    slots,
    pages,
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
  const payload = buildExport(bundle, source);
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
