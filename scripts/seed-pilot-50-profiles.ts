/**
 * 50er-Pilot: strukturierte DK-Steckbriefe für main_rank 1..50.
 * Quelle: scripts/fixtures/pilot-50.csv, Fallback fruitimap_book_candidates.
 * curated_by_team = true wird niemals überschrieben.
 *
 *   npx tsx scripts/seed-pilot-50-profiles.ts --dry-run
 *   npx tsx scripts/seed-pilot-50-profiles.ts
 *
 * Env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
 */

import { createHash } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  isPhotoMediaType,
  isUsableImageUrl,
  pickFruitPlate,
} from "../src/lib/fruit-media";
import { guardScriptText } from "../src/lib/script-guard";
import type { SpeciesMedia } from "../src/lib/species";

const CSV_PATH = resolve(process.cwd(), "scripts/fixtures/pilot-50.csv");
const TRANSLATION_LOCALES = ["en", "es", "pt", "fr", "it", "ja"] as const;
const HASH_VERSION = "v1";
const SOURCE_FIELDS = [
  "best_use",
  "prep_tip",
  "flavor_notes",
  "pairings_notes",
  "pollination_notes",
  "care_notes",
] as const;

type TranslationLocale = (typeof TRANSLATION_LOCALES)[number];
type PilotRow = {
  mainRank: number;
  speciesId: string;
  scientificName: string;
  family: string;
  groupColorHex: string;
  isBookmarkedDogEar: boolean;
};

type DkTexts = {
  flavor_notes: string;
  fruit_summary: string;
  usage_and_warnings: string;
  harvest_path: string;
  care_and_habitat: string;
  accordion_meta: AccordionMeta;
};

type AccordionMeta = {
  synonyms: string[];
  sources: string[];
  taxonomy: {
    family: string;
    genus: string;
    scientific_name: string;
    authorship: string | null;
  };
};

type ProfileRow = {
  species_id: string;
  curated_by_team: boolean | null;
  flavor_notes: string | null;
  fruit_summary: string | null;
  usage_and_warnings: string | null;
  harvest_path: string | null;
  care_and_habitat: string | null;
  best_use: string | null;
  prep_tip: string | null;
  pairings_notes: string | null;
  pollination_notes: string | null;
  care_notes: string | null;
  years_to_fruit: number | null;
  self_fertile: boolean | null;
  growth_forms: string[] | null;
  usda_hardiness_zones: number[] | null;
  colors: string[] | null;
  tastes: string[] | null;
  uses: string[] | null;
  used_parts: string[] | null;
  size_label: string | null;
  fruit_size_cm_min: number | null;
  fruit_size_cm_max: number | null;
  seed_count_min: number | null;
  seed_count_max: number | null;
  seed_count_notes: string | null;
  unique_feature: string | null;
  where_to_find: string | null;
  distribution: string | null;
  storage_notes: string | null;
};

type TranslationRow = {
  species_id: string;
  locale: string;
  best_use: string | null;
  prep_tip: string | null;
  flavor_notes: string | null;
  pairings_notes: string | null;
  pollination_notes: string | null;
  care_notes: string | null;
  source_hash: string | null;
};

type Copy = {
  unknownFlavor: string;
  unknownFruit: string;
  unknownUse: string;
  unknownHarvest: string;
  unknownCare: string;
  peelFlesh: string;
  seedsSize: string;
  fresh: string;
  juice: string;
  jam: string;
  cooking: string;
  warning: string;
  years: string;
  yearsUnknown: string;
  pollination: string;
  selfYes: string;
  selfNo: string;
  selfUnknown: string;
  growth: string;
  pot: string;
  usdaUnknown: string;
  usda: string;
  lightSoilWater: string;
  habitat: string;
  tree: string;
  shrub: string;
  climber: string;
  creeper: string;
};

const COPY: Record<"de" | TranslationLocale, Copy> = {
  de: {
    unknownFlavor:
      "Geschmack, Süße, Säure, Textur und ein Vergleich mit bekannten Früchten sind für diese Art noch nicht gesichert.",
    unknownFruit:
      "Schale, Fruchtfleisch, Kerne und Größe sind für diese Art noch nicht gesichert.",
    unknownUse:
      "Frischverzehr, Saft, Marmelade und Kochen sind für diese Art noch nicht gesichert. Unbekannte Hinweise bleiben offen.",
    unknownHarvest:
      "Jahre bis zur ersten Frucht, Bestäubung und Selbstfruchtbarkeit sind für diese Art noch nicht gesichert.",
    unknownCare:
      "Wuchsform, Topftauglichkeit, USDA-Zone, Licht, Boden und Wasser sind für diese Art nur teilweise belegt.",
    peelFlesh: "Schale und Fruchtfleisch",
    seedsSize: "Kerne und Größe",
    fresh: "Frisch",
    juice: "Saft",
    jam: "Marmelade",
    cooking: "Kochen",
    warning: "Hinweise",
    years: "Jahre bis zur ersten Frucht",
    yearsUnknown: "Jahre bis zur ersten Frucht sind nicht gesichert.",
    pollination: "Bestäubung",
    selfYes: "Die Art gilt als selbstfruchtbar.",
    selfNo: "Die Art gilt als nicht selbstfruchtbar.",
    selfUnknown: "Selbstfruchtbarkeit ist nicht gesichert.",
    growth: "Wuchsform",
    pot: "Topftauglichkeit ist für diese Art nicht gesichert.",
    usdaUnknown: "USDA-Zonen sind für diese Art noch nicht gesichert.",
    usda: "USDA-Zonen",
    lightSoilWater: "Licht, Boden und Wasser",
    habitat: "Standort",
    tree: "Baum",
    shrub: "Busch",
    climber: "Kletterpflanze",
    creeper: "Kriechpflanze",
  },
  en: {
    unknownFlavor:
      "Taste, sweetness, acidity, texture and a comparison with familiar fruits are not yet confirmed for this species.",
    unknownFruit:
      "Peel, flesh, seeds and size are not yet confirmed for this species.",
    unknownUse:
      "Fresh eating, juice, jam and cooking are not yet confirmed for this species. Unknown cautions stay open.",
    unknownHarvest:
      "Years to first fruit, pollination and self-fertility are not yet confirmed for this species.",
    unknownCare:
      "Growth form, pot suitability, USDA zone, light, soil and water are only partly documented for this species.",
    peelFlesh: "Peel and flesh",
    seedsSize: "Seeds and size",
    fresh: "Fresh",
    juice: "Juice",
    jam: "Jam",
    cooking: "Cooking",
    warning: "Notes",
    years: "Years to first fruit",
    yearsUnknown: "Years to first fruit are not confirmed.",
    pollination: "Pollination",
    selfYes: "The species is regarded as self-fertile.",
    selfNo: "The species is regarded as not self-fertile.",
    selfUnknown: "Self-fertility is not confirmed.",
    growth: "Growth form",
    pot: "Pot suitability is not confirmed for this species.",
    usdaUnknown: "USDA zones are not yet confirmed for this species.",
    usda: "USDA zones",
    lightSoilWater: "Light, soil and water",
    habitat: "Habitat",
    tree: "tree",
    shrub: "shrub",
    climber: "climber",
    creeper: "creeper",
  },
  es: {
    unknownFlavor:
      "El sabor, el dulzor, la acidez, la textura y la comparación con frutas conocidas aún no están confirmados para esta especie.",
    unknownFruit:
      "La cáscara, la pulpa, las semillas y el tamaño aún no están confirmados para esta especie.",
    unknownUse:
      "El consumo en fresco, el zumo, la mermelada y la cocción aún no están confirmados. Los avisos desconocidos quedan abiertos.",
    unknownHarvest:
      "Los años hasta el primer fruto, la polinización y la autofertilidad aún no están confirmados.",
    unknownCare:
      "La forma de crecimiento, el cultivo en maceta, la zona USDA, la luz, el suelo y el agua solo están documentados en parte.",
    peelFlesh: "Cáscara y pulpa",
    seedsSize: "Semillas y tamaño",
    fresh: "Fresco",
    juice: "Zumo",
    jam: "Mermelada",
    cooking: "Cocción",
    warning: "Avisos",
    years: "Años hasta el primer fruto",
    yearsUnknown: "Los años hasta el primer fruto no están confirmados.",
    pollination: "Polinización",
    selfYes: "La especie se considera autofértil.",
    selfNo: "La especie se considera no autofértil.",
    selfUnknown: "La autofertilidad no está confirmada.",
    growth: "Forma de crecimiento",
    pot: "La aptitud para maceta no está confirmada.",
    usdaUnknown: "Las zonas USDA aún no están confirmadas.",
    usda: "Zonas USDA",
    lightSoilWater: "Luz, suelo y agua",
    habitat: "Hábitat",
    tree: "árbol",
    shrub: "arbusto",
    climber: "trepadora",
    creeper: "rastrera",
  },
  pt: {
    unknownFlavor:
      "Sabor, doçura, acidez, textura e a comparação com frutas conhecidas ainda não estão confirmados para esta espécie.",
    unknownFruit:
      "Casca, polpa, sementes e tamanho ainda não estão confirmados para esta espécie.",
    unknownUse:
      "Consumo fresco, sumo, geleia e cozedura ainda não estão confirmados. Avisos desconhecidos ficam em aberto.",
    unknownHarvest:
      "Anos até o primeiro fruto, polinização e autofertilidade ainda não estão confirmados.",
    unknownCare:
      "Hábito, cultivo em vaso, zona USDA, luz, solo e água estão apenas parcialmente documentados.",
    peelFlesh: "Casca e polpa",
    seedsSize: "Sementes e tamanho",
    fresh: "Fresco",
    juice: "Sumo",
    jam: "Geleia",
    cooking: "Cozedura",
    warning: "Avisos",
    years: "Anos até o primeiro fruto",
    yearsUnknown: "Os anos até o primeiro fruto não estão confirmados.",
    pollination: "Polinização",
    selfYes: "A espécie é considerada autofértil.",
    selfNo: "A espécie é considerada não autofértil.",
    selfUnknown: "A autofertilidade não está confirmada.",
    growth: "Hábito",
    pot: "A aptidão para vaso não está confirmada.",
    usdaUnknown: "As zonas USDA ainda não estão confirmadas.",
    usda: "Zonas USDA",
    lightSoilWater: "Luz, solo e água",
    habitat: "Habitat",
    tree: "árvore",
    shrub: "arbusto",
    climber: "trepadeira",
    creeper: "rastejante",
  },
  fr: {
    unknownFlavor:
      "Le goût, le sucre, l'acidité, la texture et la comparaison avec des fruits connus ne sont pas encore confirmés pour cette espèce.",
    unknownFruit:
      "La peau, la chair, les graines et la taille ne sont pas encore confirmées pour cette espèce.",
    unknownUse:
      "La consommation fraîche, le jus, la confiture et la cuisson ne sont pas encore confirmés. Les mises en garde inconnues restent ouvertes.",
    unknownHarvest:
      "Les années jusqu'au premier fruit, la pollinisation et l'autofertilité ne sont pas encore confirmées.",
    unknownCare:
      "Le port, la culture en pot, la zone USDA, la lumière, le sol et l'eau ne sont que partiellement documentés.",
    peelFlesh: "Peau et chair",
    seedsSize: "Graines et taille",
    fresh: "Frais",
    juice: "Jus",
    jam: "Confiture",
    cooking: "Cuisson",
    warning: "Notes",
    years: "Années jusqu'au premier fruit",
    yearsUnknown: "Les années jusqu'au premier fruit ne sont pas confirmées.",
    pollination: "Pollinisation",
    selfYes: "L'espèce est considérée comme autofertile.",
    selfNo: "L'espèce est considérée comme non autofertile.",
    selfUnknown: "L'autofertilité n'est pas confirmée.",
    growth: "Port",
    pot: "L'aptitude au pot n'est pas confirmée.",
    usdaUnknown: "Les zones USDA ne sont pas encore confirmées.",
    usda: "Zones USDA",
    lightSoilWater: "Lumière, sol et eau",
    habitat: "Habitat",
    tree: "arbre",
    shrub: "arbuste",
    climber: "grimpante",
    creeper: "rampante",
  },
  it: {
    unknownFlavor:
      "Gusto, dolcezza, acidità, consistenza e il confronto con frutti noti non sono ancora confermati per questa specie.",
    unknownFruit:
      "Buccia, polpa, semi e dimensione non sono ancora confermati per questa specie.",
    unknownUse:
      "Consumo fresco, succo, marmellata e cottura non sono ancora confermati. Gli avvisi sconosciuti restano aperti.",
    unknownHarvest:
      "Anni al primo frutto, impollinazione e autofertilità non sono ancora confermati.",
    unknownCare:
      "Portamento, vaso, zona USDA, luce, suolo e acqua sono documentati solo in parte.",
    peelFlesh: "Buccia e polpa",
    seedsSize: "Semi e dimensione",
    fresh: "Fresco",
    juice: "Succo",
    jam: "Marmellata",
    cooking: "Cottura",
    warning: "Note",
    years: "Anni al primo frutto",
    yearsUnknown: "Gli anni al primo frutto non sono confermati.",
    pollination: "Impollinazione",
    selfYes: "La specie è considerata autofertile.",
    selfNo: "La specie è considerata non autofertile.",
    selfUnknown: "L'autofertilità non è confermata.",
    growth: "Portamento",
    pot: "L'idoneità al vaso non è confermata.",
    usdaUnknown: "Le zone USDA non sono ancora confermate.",
    usda: "Zone USDA",
    lightSoilWater: "Luce, suolo e acqua",
    habitat: "Habitat",
    tree: "albero",
    shrub: "arbusto",
    climber: "rampicante",
    creeper: "strisciante",
  },
  ja: {
    unknownFlavor:
      "この種の味、甘み、酸味、食感、既知の果実との比較はまだ確認されていません。",
    unknownFruit: "この種の果皮、果肉、種子、大きさはまだ確認されていません。",
    unknownUse:
      "生食、果汁、ジャム、加熱調理はまだ確認されていません。不明な注意点は未記載のままです。",
    unknownHarvest:
      "初結実までの年数、受粉、自家結実性はまだ確認されていません。",
    unknownCare:
      "樹形、鉢植え適性、USDA帯、光、土壌、水分は一部のみ記録されています。",
    peelFlesh: "果皮と果肉",
    seedsSize: "種子と大きさ",
    fresh: "生食",
    juice: "果汁",
    jam: "ジャム",
    cooking: "加熱",
    warning: "注意",
    years: "初結実までの年数",
    yearsUnknown: "初結実までの年数は確認されていません。",
    pollination: "受粉",
    selfYes: "この種は自家結実するとされています。",
    selfNo: "この種は自家結実しないとされています。",
    selfUnknown: "自家結実性は確認されていません。",
    growth: "樹形",
    pot: "鉢植え適性は確認されていません。",
    usdaUnknown: "USDA帯はまだ確認されていません。",
    usda: "USDA帯",
    lightSoilWater: "光・土壌・水分",
    habitat: "生育地",
    tree: "高木",
    shrub: "低木",
    climber: "つる植物",
    creeper: "ほふく植物",
  },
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

function requireEnv(names: string[]): string {
  for (const name of names) {
    const value = process.env[name]?.trim();
    if (value) return value;
  }
  throw new Error(`Fehlende Umgebungsvariable: ${names.join(" oder ")}`);
}

function filled(value: string | null | undefined): string | null {
  const text = value?.trim();
  return text ? text : null;
}

function joinSentences(parts: Array<string | null | undefined>): string {
  return parts
    .map((part) => filled(part))
    .filter((part): part is string => Boolean(part))
    .join(" ");
}

function growthLabel(forms: string[] | null | undefined, copy: Copy): string | null {
  if (!forms?.length) return null;
  const labels = forms.map((form) => {
    if (form === "tree") return copy.tree;
    if (form === "shrub") return copy.shrub;
    if (form === "climber") return copy.climber;
    if (form === "creeper") return copy.creeper;
    return form;
  });
  return labels.join(", ");
}

function fruitMorphology(text: string | null, locale: "de" | TranslationLocale): string | null {
  const source = filled(text);
  if (!source) return null;
  const pattern =
    locale === "de"
      ? /schale|fruchtfleisch|kern|samen|größe|essbar/i
      : locale === "ja"
        ? /果皮|果肉|種子|大きさ/
        : /peel|skin|rind|flesh|pulp|seed|size|cáscara|pulpa|semilla|casca|polpa|semente|peau|chair|graine|buccia|polpa|seme/i;
  const hits = source
    .split(/(?<=[.!?。])\s+/)
    .map((part) => part.trim())
    .filter((part) => pattern.test(part));
  return hits.length ? hits.join(" ") : null;
}

function sizeLabel(profile: ProfileRow): string | null {
  if (filled(profile.size_label)) return profile.size_label!.trim();
  if (profile.fruit_size_cm_min != null && profile.fruit_size_cm_max != null) {
    return `${profile.fruit_size_cm_min}–${profile.fruit_size_cm_max} cm`;
  }
  if (profile.fruit_size_cm_min != null) return `${profile.fruit_size_cm_min} cm`;
  if (profile.fruit_size_cm_max != null) return `${profile.fruit_size_cm_max} cm`;
  return null;
}

function seedLabel(profile: ProfileRow): string | null {
  if (filled(profile.seed_count_notes)) return profile.seed_count_notes!.trim();
  if (profile.seed_count_min != null && profile.seed_count_max != null) {
    return `${profile.seed_count_min}–${profile.seed_count_max}`;
  }
  if (profile.seed_count_min != null) return String(profile.seed_count_min);
  if (profile.seed_count_max != null) return String(profile.seed_count_max);
  return null;
}

function sourceHash(source: Record<(typeof SOURCE_FIELDS)[number], string>): string {
  const payload = [HASH_VERSION, ...SOURCE_FIELDS.map((field) => source[field])].join(
    "\u001f",
  );
  return createHash("sha256").update(payload, "utf8").digest("hex");
}

function parseCsv(text: string): PilotRow[] {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const rows: PilotRow[] = [];
  for (const line of lines.slice(1)) {
    const [rank, speciesId, scientificName, family, color, dogEar] = line.split(",");
    const mainRank = Number(rank);
    if (!Number.isFinite(mainRank) || mainRank < 1 || mainRank > 50) continue;
    rows.push({
      mainRank,
      speciesId: speciesId.trim(),
      scientificName: scientificName.trim(),
      family: family.trim(),
      groupColorHex: (color || "#1E4D3B").trim(),
      isBookmarkedDogEar: dogEar?.trim() === "true",
    });
  }
  return rows.sort((a, b) => a.mainRank - b.mainRank);
}

function composeDk(input: {
  locale: "de" | TranslationLocale;
  scientificName: string;
  family: string;
  genus: string;
  authorship: string | null;
  flavor: string | null;
  fruitHint: string | null;
  bestUse: string | null;
  prepTip: string | null;
  pairings: string | null;
  pollination: string | null;
  care: string | null;
  profile: ProfileRow;
  synonyms: string[];
  sources: string[];
}): DkTexts {
  const copy = COPY[input.locale];
  const flavor = filled(input.flavor) ?? copy.unknownFlavor;
  const fruitBits = [
    fruitMorphology(input.fruitHint, input.locale),
    input.profile.colors?.length
      ? `${copy.peelFlesh}: ${input.profile.colors.join(", ")}`
      : null,
    seedLabel(input.profile) || sizeLabel(input.profile)
      ? `${copy.seedsSize}: ${[seedLabel(input.profile), sizeLabel(input.profile)]
          .filter(Boolean)
          .join(" · ")}`
      : null,
  ];
  const fruit = joinSentences(fruitBits) || copy.unknownFruit;
  const usage = joinSentences([
    filled(input.bestUse) ? `${copy.fresh}: ${input.bestUse}` : null,
    filled(input.prepTip) ? `${copy.warning}: ${input.prepTip}` : null,
    filled(input.pairings),
    !filled(input.bestUse) && !filled(input.prepTip) ? copy.unknownUse : null,
  ]);
  const harvest = joinSentences([
    input.profile.years_to_fruit != null
      ? `${copy.years}: ${input.profile.years_to_fruit}.`
      : copy.yearsUnknown,
    filled(input.pollination)
      ? `${copy.pollination}: ${input.pollination}`
      : null,
    input.profile.self_fertile === true
      ? copy.selfYes
      : input.profile.self_fertile === false
        ? copy.selfNo
        : copy.selfUnknown,
  ]);
  const usda = input.profile.usda_hardiness_zones?.length
    ? `${copy.usda}: ${input.profile.usda_hardiness_zones.join(", ")}.`
    : copy.usdaUnknown;
  const care = joinSentences([
    growthLabel(input.profile.growth_forms, copy)
      ? `${copy.growth}: ${growthLabel(input.profile.growth_forms, copy)}.`
      : null,
    copy.pot,
    usda,
    filled(input.care) ? `${copy.lightSoilWater}: ${input.care}` : copy.unknownCare,
    filled(input.profile.where_to_find) || filled(input.profile.distribution)
      ? `${copy.habitat}: ${[input.profile.where_to_find, input.profile.distribution]
          .filter(Boolean)
          .join(" · ")}`
      : null,
  ]);

  return {
    flavor_notes: flavor,
    fruit_summary: fruit,
    usage_and_warnings: usage || copy.unknownUse,
    harvest_path: harvest || copy.unknownHarvest,
    care_and_habitat: care || copy.unknownCare,
    accordion_meta: {
      synonyms: input.synonyms,
      sources: input.sources,
      taxonomy: {
        family: input.family,
        genus: input.genus,
        scientific_name: input.scientificName,
        authorship: input.authorship,
      },
    },
  };
}

function guardDk(speciesId: string, locale: string, texts: DkTexts): DkTexts {
  const fields: Array<keyof Omit<DkTexts, "accordion_meta">> = [
    "flavor_notes",
    "fruit_summary",
    "usage_and_warnings",
    "harvest_path",
    "care_and_habitat",
  ];
  const next = { ...texts };
  for (const field of fields) {
    next[field] = guardScriptText(speciesId, locale, field, texts[field]).text ?? texts[field];
  }
  return next;
}

function pickPilotPlate(media: SpeciesMedia[]): SpeciesMedia | null {
  const credited = media.filter(
    (item) =>
      isPhotoMediaType(item.media_type) &&
      isUsableImageUrl(item.url) &&
      filled(item.license) &&
      filled(item.attribution),
  );
  return pickFruitPlate(credited.length ? credited : media);
}

async function loadPilotRows(sb: SupabaseClient): Promise<PilotRow[]> {
  if (existsSync(CSV_PATH)) {
    const rows = parseCsv(readFileSync(CSV_PATH, "utf8"));
    if (rows.length === 50) return rows;
  }
  const { data, error } = await sb
    .from("fruitimap_book_candidates")
    .select(
      "main_rank, species_id, scientific_name, family, group_color_hex, is_bookmarked_dog_ear",
    )
    .gte("main_rank", 1)
    .lte("main_rank", 50)
    .order("main_rank", { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []).map((row) => ({
    mainRank: Number(row.main_rank),
    speciesId: String(row.species_id),
    scientificName: String(row.scientific_name),
    family: String(row.family),
    groupColorHex: String(row.group_color_hex || "#1E4D3B"),
    isBookmarkedDogEar: row.is_bookmarked_dog_ear === true,
  }));
}

async function main() {
  loadEnvFiles();
  const dryRun = process.argv.includes("--dry-run");
  const sb = createClient(
    requireEnv(["SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_URL"]),
    requireEnv(["SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_SECRET_KEY"]),
    { auth: { persistSession: false, autoRefreshToken: false } },
  );

  const probe = await sb.from("species_profiles").select("fruit_summary").limit(1);
  if (probe.error) {
    throw new Error(
      `DK-Spalten fehlen. Zuerst supabase/migrations/014_pilot_dk_profiles_and_book_media.sql anwenden. ${probe.error.message}`,
    );
  }

  const pilot = await loadPilotRows(sb);
  if (pilot.length !== 50) {
    throw new Error(`Pilot braucht 50 Arten, gefunden: ${pilot.length}`);
  }

  let written = 0;
  let skippedCurated = 0;
  let mediaLinked = 0;

  for (const row of pilot) {
    const { data: profile, error: profileError } = await sb
      .from("species_profiles")
      .select(
        "species_id, curated_by_team, flavor_notes, fruit_summary, usage_and_warnings, harvest_path, care_and_habitat, best_use, prep_tip, pairings_notes, pollination_notes, care_notes, years_to_fruit, self_fertile, growth_forms, usda_hardiness_zones, colors, tastes, uses, used_parts, size_label, fruit_size_cm_min, fruit_size_cm_max, seed_count_min, seed_count_max, seed_count_notes, unique_feature, where_to_find, distribution, storage_notes",
      )
      .eq("species_id", row.speciesId)
      .maybeSingle();
    if (profileError) throw new Error(profileError.message);
    if (!profile) {
      console.warn(`skip missing profile · ${row.scientificName}`);
      continue;
    }
    const current = profile as ProfileRow;
    if (current.curated_by_team === true) {
      skippedCurated += 1;
      console.log(`skip curated · ${row.mainRank} · ${row.scientificName}`);
      continue;
    }

    const [{ data: species }, { data: synonyms }, { data: mediaRows }, { data: translations }] =
      await Promise.all([
        sb
          .from("species")
          .select("id, scientific_name, authorship, genus_id, genera(scientific_name)")
          .eq("id", row.speciesId)
          .maybeSingle(),
        sb
          .from("taxonomic_synonyms")
          .select("synonym_name")
          .eq("species_id", row.speciesId),
        sb
          .from("species_media")
          .select(
            "id, species_id, media_type, url, caption, is_primary, is_cover, sort_order, source, source_name, source_url, license, attribution, needs_review",
          )
          .eq("species_id", row.speciesId),
        sb
          .from("species_profile_translations")
          .select(
            "species_id, locale, best_use, prep_tip, flavor_notes, pairings_notes, pollination_notes, care_notes, source_hash",
          )
          .eq("species_id", row.speciesId),
      ]);

    const genusRaw = (species as { genera?: { scientific_name?: string } | { scientific_name?: string }[] } | null)
      ?.genera;
    const genus = Array.isArray(genusRaw)
      ? genusRaw[0]?.scientific_name ?? ""
      : genusRaw?.scientific_name ?? row.scientificName.split(" ")[0];
    const media = (mediaRows ?? []) as SpeciesMedia[];
    const plate = pickPilotPlate(media);
    const sources = [
      ...new Set(
        (mediaRows ?? [])
          .map((item) =>
            [item.source_name ?? item.source, item.license, item.attribution]
              .filter(Boolean)
              .join(" · "),
          )
          .filter(Boolean),
      ),
    ];
    const synonymNames = (synonyms ?? [])
      .map((item) => String(item.synonym_name ?? "").trim())
      .filter(Boolean);

    const german = guardDk(
      row.speciesId,
      "de",
      composeDk({
        locale: "de",
        scientificName: row.scientificName,
        family: row.family,
        genus,
        authorship: (species as { authorship?: string | null } | null)?.authorship ?? null,
        flavor: current.flavor_notes,
        fruitHint: current.flavor_notes,
        bestUse: current.best_use,
        prepTip: current.prep_tip,
        pairings: current.pairings_notes,
        pollination: current.pollination_notes,
        care: current.care_notes,
        profile: current,
        synonyms: synonymNames,
        sources,
      }),
    );

    const germanMaster = {
      best_use: filled(current.best_use) ?? german.usage_and_warnings,
      prep_tip: filled(current.prep_tip) ?? german.usage_and_warnings,
      flavor_notes: filled(current.flavor_notes) ?? german.flavor_notes,
      pairings_notes: filled(current.pairings_notes) ?? german.usage_and_warnings,
      pollination_notes: filled(current.pollination_notes) ?? german.harvest_path,
      care_notes: filled(current.care_notes) ?? german.care_and_habitat,
    };

    if (!dryRun) {
      const { error: writeError } = await sb
        .from("species_profiles")
        .update({
          flavor_notes: germanMaster.flavor_notes,
          fruit_summary: german.fruit_summary,
          usage_and_warnings: german.usage_and_warnings,
          harvest_path: german.harvest_path,
          care_and_habitat: german.care_and_habitat,
          accordion_meta: german.accordion_meta,
          best_use: germanMaster.best_use,
          prep_tip: germanMaster.prep_tip,
          pairings_notes: germanMaster.pairings_notes,
          pollination_notes: germanMaster.pollination_notes,
          care_notes: germanMaster.care_notes,
          needs_review: true,
        })
        .eq("species_id", row.speciesId)
        .or("curated_by_team.is.null,curated_by_team.eq.false");
      if (writeError) throw new Error(`${row.scientificName}: ${writeError.message}`);
    }

    const translationByLocale = new Map(
      ((translations ?? []) as TranslationRow[]).map((item) => [item.locale, item]),
    );
    const hash = sourceHash(germanMaster);

    for (const locale of TRANSLATION_LOCALES) {
      const existing = translationByLocale.get(locale);
      const composed = guardDk(
        row.speciesId,
        locale,
        composeDk({
          locale,
          scientificName: row.scientificName,
          family: row.family,
          genus,
          authorship: (species as { authorship?: string | null } | null)?.authorship ?? null,
          flavor: existing?.flavor_notes ?? german.flavor_notes,
          fruitHint: existing?.flavor_notes ?? german.fruit_summary,
          bestUse: existing?.best_use ?? german.usage_and_warnings,
          prepTip: existing?.prep_tip ?? german.usage_and_warnings,
          pairings: existing?.pairings_notes ?? null,
          pollination: existing?.pollination_notes ?? german.harvest_path,
          care: existing?.care_notes ?? german.care_and_habitat,
          profile: current,
          synonyms: synonymNames,
          sources,
        }),
      );
      if (dryRun) continue;
      const payload = {
        species_id: row.speciesId,
        locale,
        best_use: filled(existing?.best_use) ?? composed.usage_and_warnings,
        prep_tip: filled(existing?.prep_tip) ?? composed.usage_and_warnings,
        flavor_notes: filled(existing?.flavor_notes) ?? composed.flavor_notes,
        pairings_notes: filled(existing?.pairings_notes) ?? composed.usage_and_warnings,
        pollination_notes: filled(existing?.pollination_notes) ?? composed.harvest_path,
        care_notes: filled(existing?.care_notes) ?? composed.care_and_habitat,
        fruit_summary: composed.fruit_summary,
        usage_and_warnings: composed.usage_and_warnings,
        harvest_path: composed.harvest_path,
        care_and_habitat: composed.care_and_habitat,
        accordion_meta: composed.accordion_meta,
        source_hash: existing?.source_hash && filled(current.flavor_notes) ? existing.source_hash : hash,
        translation_source: existing ? `pilot-dk:${locale}` : `pilot-dk-fallback:${locale}`,
        needs_review: true,
      };
      const { error: translationError } = await sb
        .from("species_profile_translations")
        .upsert(payload, { onConflict: "species_id,locale" });
      if (translationError) {
        throw new Error(`${row.scientificName} ${locale}: ${translationError.message}`);
      }
    }

    if (plate) {
      if (!dryRun) {
        const { error: mediaError } = await sb
          .from("fruitimap_book_curation")
          .update({
            plate_media_id: plate.id,
            plate_url: plate.url,
            plate_license: plate.license ?? null,
            plate_attribution: plate.attribution ?? null,
            group_color_hex: row.groupColorHex,
          })
          .eq("species_id", row.speciesId);
        if (mediaError) throw new Error(`${row.scientificName} media: ${mediaError.message}`);
      }
      mediaLinked += 1;
    }

    written += 1;
    console.log(
      `${dryRun ? "dry-run" : "write"} · ${row.mainRank} · ${row.scientificName} · media ${plate?.id ?? "none"}`,
    );
  }

  console.log(
    `done · written ${written} · skipped curated ${skippedCurated} · media ${mediaLinked}`,
  );
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
