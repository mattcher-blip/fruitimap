/**
 * Übersetzt die deutschen Master-Texte aus species_profiles.
 * Schreibt nur fehlende oder per source_hash veraltete Übersetzungen.
 *
 *   npx tsx scripts/translate-species-profiles.ts --dry-run --locales en,pt --species "Plinia edulis,Abrus precatorius,Abelmoschus esculentus"
 *   npx tsx scripts/translate-species-profiles.ts --limit 50 --offset 0 --locales en
 *
 * Env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY,
 *      OPENAI_API_KEY oder XAI_API_KEY / GROQ_API_KEY / OPENROUTER_API_KEY
 */

import { createHash } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  detectScriptLeaks,
  guardRecordTexts,
  reportScriptLeaks,
} from "../src/lib/script-guard";

const DEFAULT_LIMIT = 50;
const DEFAULT_OPENAI_MODEL = "gpt-4o";
const AI_SLEEP_MS = 700;
const MAX_FETCH_ATTEMPTS = 6;
const ID_IN_CHUNK = 50;
const FETCH_TIMEOUT_MS = 90_000;
const USER_AGENT = "Fruitimap/0.1 (species-profile translation; educational catalog)";
const HASH_VERSION = "v1";

const SOURCE_FIELDS = [
  "best_use",
  "prep_tip",
  "flavor_notes",
  "pairings_notes",
  "pollination_notes",
  "care_notes",
] as const;
type SourceField = (typeof SOURCE_FIELDS)[number];

const TARGET_LOCALES = ["en", "es", "pt", "fr", "it", "ja"] as const;
type TargetLocale = (typeof TARGET_LOCALES)[number];

type CliOptions = {
  limit: number;
  offset: number;
  dryRun: boolean;
  help: boolean;
  locales: TargetLocale[];
  model: string | null;
  speciesNames: string[];
  blockScriptLeaks: boolean;
};

type SpeciesRow = {
  id: string;
  scientific_name: string;
};

type ProfileRow = {
  species_id: string;
  best_use: string | null;
  prep_tip: string | null;
  flavor_notes: string | null;
  pairings_notes: string | null;
  pollination_notes: string | null;
  care_notes: string | null;
};

type TranslationRow = {
  species_id: string;
  locale: string;
  source_hash: string | null;
  best_use: string | null;
  prep_tip: string | null;
  flavor_notes: string | null;
  pairings_notes: string | null;
  pollination_notes: string | null;
  care_notes: string | null;
};

type VernacularRow = {
  species_id: string;
  name: string;
  language_code: string;
  is_preferred: boolean;
};

type TranslationDraft = Record<SourceField, string>;

type AiConfig = {
  apiKey: string;
  baseUrl: string;
  model: string;
  provider: string;
};

type GlossaryEntry = {
  de: string;
  values: Record<TargetLocale, string>;
};

const GLOSSARY: GlossaryEntry[] = [
  {
    de: "giftig",
    values: {
      en: "toxic",
      es: "tóxico",
      pt: "tóxico",
      fr: "toxique",
      it: "tossico",
      ja: "有毒",
    },
  },
  {
    de: "hochgiftig",
    values: {
      en: "highly toxic",
      es: "altamente tóxico",
      pt: "altamente tóxico",
      fr: "hautement toxique",
      it: "altamente tossico",
      ja: "猛毒",
    },
  },
  {
    de: "nicht verzehren",
    values: {
      en: "do not eat",
      es: "no consumir",
      pt: "não consumir",
      fr: "ne pas consommer",
      it: "non consumare",
      ja: "食べないでください",
    },
  },
  {
    de: "lebensgefährlich",
    values: {
      en: "life-threatening",
      es: "potencialmente mortal",
      pt: "potencialmente fatal",
      fr: "potentiellement mortel",
      it: "potenzialmente letale",
      ja: "生命に危険",
    },
  },
  {
    de: "selbstfruchtbar",
    values: {
      en: "self-fertile",
      es: "autofértil",
      pt: "autofértil",
      fr: "autofertile",
      it: "autofertile",
      ja: "自家結実性",
    },
  },
  {
    de: "Befruchter",
    values: {
      en: "pollinizer",
      es: "polinizador",
      pt: "polinizador",
      fr: "pollinisateur",
      it: "impollinatore",
      ja: "受粉樹",
    },
  },
];

const WARNING_RULES: {
  id: string;
  source: RegExp;
  target: Record<TargetLocale, RegExp>;
}[] = [
  {
    id: "hochgiftig",
    source: /hochgiftig|lebensgefährlich/i,
    target: {
      en: /highly toxic|deadly|lethal|life-threatening/i,
      es: /altamente t[oó]xic|mortal|letal/i,
      pt: /altamente t[oó]xic|extremamente t[oó]xic|fatal|letal|mortal/i,
      fr: /hautement toxique|mortel|l[ée]tal/i,
      it: /altamente tossic|letale|mortale/i,
      ja: /猛毒|致命|生命に危険/,
    },
  },
  {
    id: "giftig",
    source: /(?<!un)giftig(?!keit)|toxisch/i,
    target: {
      en: /toxic|poison/i,
      es: /t[oó]xic|veneno/i,
      pt: /t[oó]xic|venen/i,
      fr: /toxique|toxicit|poison|v[ée]n[ée]n/i,
      it: /tossic|velen/i,
      ja: /有毒|毒/,
    },
  },
  {
    id: "nicht-verzehren",
    source:
      /nicht (?:zu |roh zu )?(verzehren|essen|verzehrt)|kein verzehr|nicht (zum|für den) verzehr|(?:den |der )?verzehr(?:en)?\s+(?:zu\s+)?vermeiden|rohverzehr.{0,30}vermeiden|nicht essbar|nicht für den menschlichen konsum/i,
    target: {
      en: /do not (eat|consume)|should not be (eaten|consumed)|must not be (eaten|consumed)|never be (eaten|consumed)|not to (eat|consume)|not (be |being )?(eaten|consumed|edible)|if not edible|unless .{0,80}edible|whether .{0,60}edible.{0,40}not (confirmed|known|certain|established|verified)|not confirmed (to be )?edible|edibility (is )?(not confirmed|unknown|unclear|unconfirmed|uncertain)|uncertain edibility|inedible|not (be )?(suitable|intended|fit|recommended|advised|used|known|considered) for .{0,20}(consumption|eating)|not for (human )?consumption|not (used as food|considered edible|regularly (eaten|consumed))|consumption (should be avoided|is not (advised|recommended)|not advised)|(avoid|avoided) consumption|advisable not to (eat|consume)|should not be prepared for consumption|not prepared for consumption|culinary use is not recommended|caution is (advised|recommended)|advisable to remove|remove .{0,50} before (consumption|eating)|without .{0,60}information.{0,90}(caution|remove|advisable)|information .{0,50}(not available|unavailable|lacking).{0,40}caution/i,
      es: /no (consumir|comer|consumirse|comerse|consumid[oa]s?|ingerid[oa]s?|comid[oa]s?)|no deben?(?: ser)? (?:consumid|ingerid|comid|consumirse|comerse)|(?:no|tampoco) (?:(?:es|son|sea|sean|ser) )?(?:apt[oa]s?|adecuad[oa]s?) para (el )?consumo|no (?:(?:es|son|sea|sean|ser) )?comestibles?|no (?:es|son) directamente comestibles?|puede no ser comestibles?|incomestibles?|no se (?:recomienda|recomiendan|consume|consumen|considera|utiliza|utilizan)|generalmente no se consume|no deben? (?:consumirse|comerse)|no son conocid[oa]s? (?:para|por) (?:el |su )?consumo|comestibilidad .{0,40}(?:incierta|no est[aá] asegurada)|se debe tener precauci[oó]n|uso culinario es incierto/i,
      pt: /n[aã]o (consumir|comer|consumi-l[oa]s?|consumid[oa]s?)|n[aã]o deve(m)? ser (consumid|ingerid|comid|preparad|utilizad)|n[aã]o (é|são|e|foi|foram) (consumid|recomendad|utilizad|conhecid|considerad)|n[aã]o .{0,28}comest[ií]ve|n[aã]o .{0,24}(para|ao) (o )?consumo|n[aã]o adequad[oa]s? para (o )?consumo|evit(ar|e|ando).{0,40}consumo|consumo n[aã]o (é |e )?recomendad|desaconselh|impr[oó]pri[oa]s? para (o )?consumo|n[aã]o recomendad[oa]s? para (o )?consumo/i,
      fr: /ne pas (?:les |la |le )?(consommer|manger)|ne (?:doit|doivent) (?:en aucun cas |pas )être (consomm|mang|pr[ée]par)|(?:n['’]est|ne sont|n['’]était|n['’]étaient) (?:\w+\s+){0,2}pas consomm[ée]e?s?|pas consomm[ée]e?s?|(?:n['’]est|ne sont|n['’]était|n['’]étaient) pas comestibles?|pas (?:être )?comestibles?|non comestibles?|immangeables?|impropre [àa] la consommation|inadapt[ée]e?s? [àa] la consommation|pas (?:être )?(?:adapt[ée]e?s?|destin[ée]e?s?) [àa] (?:une |la |un )?(?:consommation|usage culinaire)|pas destin[ée]e?s? [àa] être consomm|n['’]est (?:\w+\s+){0,2}pas (?:utilis[ée]e?s?|recommand[ée]e?s?|destin[ée]e?s?|consid[ée]r[ée]e?s?|connue?) .{0,24}(?:consommation|aliment|comestible|comestibilit)|pas (?:recommand[ée]e?s?|utilis[ée]e?s?) pour la consommation|pas consid[ée]r[ée]e?s? comme comestibles?|comestibilit[ée].{0,48}(?:pas|ne peut|incertain|n['’]est pas)|utilisation culinaire (?:est (?:incertaine|d[ée]conseill)|n['’]est pas recommand)|ne pas utiliser .{0,40}(?:consommation|consommer)|pas connus? pour (?:un usage culinaire|la consommation|leur consommation)/i,
      it: /non (consumar|mangiar)|non (?:deve|devono|dovrebbe|dovrebbero) essere (?:consumat|mangiat|preparat|utilizzat)|non (?:va|vanno) (?:consumat|mangiat)|non (?:sono |è |e |siano |sia |essere )?(?:generalmente |probabilmente )?commestibil[ei]|non commestibil[ei]|non (?:sono |è |e |siano |essere )?(?:probabilmente |generalmente |presumibilmente )?adatt[oaie] (?:al |per il |alla )?consumo|non adatt[oaie] (?:al |per il |alla )?consumo|non (?:sono |è )?destinati? .{0,16}consumo|non (?:è|sono) (?:\w+\s+){0,2}(?:raccomandat|utilizzat|considerat|not|conosciut)\w* .{0,28}(?:consumo|alimento|commestibil)|non vien(?:e|gono) (?:utilizzat|consumat)\w*|non vengono (?:utilizzat|consumat)\w*|non si (?:consiglia|raccomanda) .{0,32}(?:consumo|uso culinario)|sconsigli\w*.{0,24}(?:consumo|uso culinario)|non utilizzare .{0,48}consumo|di non utilizzare|evitare .{0,40}consumo/i,
      ja: /食べない|食べるべきでは|食べることは避け|食べることは推奨され|食べることが推奨され|食べてはいけ|食べることができ(?:ず|な|ませ)|食べることはでき(?:な|ませ)|食べられ(?:ない|ません|ず|なく)|食用ではない|食用ではなく|食用でない|食用に(?:は)?適さない|食用に(?:は)?適して|食用には適さ|食用には利用され|食用に(?:は)?推奨され|食用にはされ|食用には使用され|食用として利用され|食用として(?:は)?知られて|摂取しない|摂取しては|摂取することは|摂取は推奨され|消費すべきでは|消費に(?:は)?適して|消費に(?:は)?適さない|生食には.{0,8}適して|食べる(?:の|には)適して|食べる(?:の|には)適さない|食べる前に取り除|食べるには注意|料理(?:での使用|用途)は推奨され|料理での使用は避け|食べたり.{0,20}しない|食べることはお勧めでき|食べることを推奨し|食べられるかどうか.{0,16}(?:不明|不確か|不確実|確認されていな)|食用性は(?:不明|不確か|不確実)|食用性は完全には確認されていな/,
    },
  },
];

const GAP_SOURCE =
  /keine gesicherten|nicht bekannt(?!\s+für)|nicht (gesichert|dokumentiert)|unklar|wissenslücke|wenig bekannt/i;
const GAP_TARGET: Record<TargetLocale, RegExp> = {
  en: /no reliable|no confirmed|no certain|no secured|no verified|no secure|no established|not (?:\w+\s+){0,2}(known|documented|confirmed|certain|established|secured|guaranteed|assured|verified|available)|unknown|unclear|knowledge gap|little (is )?known|poorly documented|not well documented|not widely documented|not clearly documented|no specific|no information|no secured information|no secure information|no verified information|no .{0,40} known/i,
  es: /no (hay|existen) (informaci[oó]n|datos)|no hay informaci[oó]n asegurad|no se conocen|desconocid|no documentad|poco conocid|poco documentad|no est[aá] clar|no se sabe|no est[aá]n? (?:completamente |totalmente |suficientemente |bien )?(?:confirmad|asegurad|documentad)|no se han (?:confirmad|asegurad|documentad)|inciert/i,
  pt: /n[aã]o (h[aá]|existem) (informa[cç][oõ]es|dados)|n[aã]o h[aá] detalhes.{0,60}conhecid|n[aã]o h[aá] notas de sabor espec[ií]ficas|n[aã]o h[aá] .{0,40}espec[ií]fic|desconhecid|n[aã]o documentad|pouco conhecid|n[aã]o est[aá] clar|n[aã]o se sabe|n[aã]o (é|e) certo|n[aã]o (est[aá] )?confirmad|n[aã]o (é|são|e|foi|foram|est[aá]|est[aã]o) (?:(?:completamente|totalmente|inteiramente)\s+)?(garantid|assegurad|conhecid|segur|confirmad|documentad)|n[aã]o est[aá] garantid|n[aã]o est[aá] assegurad|n[aã]o h[aá] certeza|incert/i,
  fr: /aucune information|pas d['’]informations?|peu d['’]informations?|il n['’]y a pas d['’]informations?|inconnu|non document|peu connu|peu document|pas (?:bien |largement )?document|pas clair|peu clair|flou|n['’]est pas clair|ne sont pas (?:[ée]tabli|confirm|connu|document|garanti|assur)|n['’]est pas (?:certain|confirm|[ée]tabli|connu|document|garanti|assur)|pas (?:complètement |totalement |entièrement |largement |bien )?(?:[ée]tabli|confirm|connu|document|garanti|assur)|on ne sait pas|incertain|non s[ée]curis|pas s[ée]curis|informations? non (?:v[ée]rifi|s[ée]curis)|n['’]est connue/i,
  it: /nessuna informazione|non ci sono informazioni|non esistono informazioni|sconosciut|non documentat|poco not|poco documentat|non [eè] chiar|non sono chiar|non [eè] certo|non (?:è|sono) (?:\w+\s+){0,2}documentat|non (?:sono|è) (?:\w+\s+){0,2}(?:not[oaei]|documentat|disponibil|confermat|garantit|assicurt|cert[ei]|sicur[ei]|sicuro)|non si sa|incert|informazioni non (?:certe|sicure|verificate)|non ci sono .{0,48}(?:sicur|cert[ei]|garantit|assicurt)|nessun[ae] .{0,48}(?:sicur|cert[aei]|garantit|assicurt)|non esistono .{0,48}(?:sicur|cert[ei]|garantit|assicurt)/i,
  ja: /確かな情報は(?:な|ありませ)|確実な情報は(?:な|ありませ)|確実な推奨は(?:な|ありませ)|信頼できる情報|情報はありません|情報が(?:不足|不十分|限られ|少な)|文書化されてい(?:な|ませ)|十分に文書化|あまり知られてい|知られてい(?:な|ませ)|知られておら|不明|不確か|不確実|確かでは(?:な|ありませ)|確実では(?:な|ありませ)|確認されて(?:い(?:な|ませ)|おらず|おら)|確定してい(?:な|ませ)|確保されてい(?:な|ませ)|証明されてい(?:な|ませ)|確立されてい(?:な|ませ)|記録がな|明らかではな|詳細は欠け|利用できません|具体的な(?:情報|詳細).{0,12}(?:な|ありませ)/,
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

function parseLocales(raw: string): TargetLocale[] {
  const parts = raw
    .split(",")
    .map((part) => part.trim().toLowerCase())
    .filter(Boolean);
  if (parts.length === 0) {
    throw new Error("--locales braucht mindestens eine Sprache: en, es, pt, fr, it, ja");
  }
  const locales: TargetLocale[] = [];
  for (const part of parts) {
    if (part === "de") {
      throw new Error("Deutsch ist der Master und wird nicht übersetzt");
    }
    if (!TARGET_LOCALES.includes(part as TargetLocale)) {
      throw new Error(`--locales enthält unbekannte Sprache "${part}"`);
    }
    if (!locales.includes(part as TargetLocale)) locales.push(part as TargetLocale);
  }
  return locales;
}

function parseArgs(argv: string[]): CliOptions {
  let limit = DEFAULT_LIMIT;
  let offset = 0;
  let dryRun = false;
  let help = false;
  let locales: TargetLocale[] = ["en"];
  let model: string | null = null;
  let blockScriptLeaks = false;
  const speciesNames: string[] = [];
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = argv[i + 1];
    if (arg === "--help" || arg === "-h") {
      help = true;
    } else if (arg === "--dry-run") {
      dryRun = true;
    } else if (arg === "--block-script-leaks") {
      blockScriptLeaks = true;
    } else if (arg === "--limit" && next) {
      limit = Number(next);
      i += 1;
    } else if (arg.startsWith("--limit=")) {
      limit = Number(arg.slice("--limit=".length));
    } else if (arg === "--offset" && next) {
      offset = Number(next);
      i += 1;
    } else if (arg.startsWith("--offset=")) {
      offset = Number(arg.slice("--offset=".length));
    } else if (arg === "--locales" && next) {
      locales = parseLocales(next);
      i += 1;
    } else if (arg.startsWith("--locales=")) {
      locales = parseLocales(arg.slice("--locales=".length));
    } else if (arg === "--model" && next) {
      model = next.trim();
      i += 1;
    } else if (arg.startsWith("--model=")) {
      model = arg.slice("--model=".length).trim();
    } else if (arg === "--species" && next) {
      speciesNames.push(
        ...next
          .split(",")
          .map((name) => name.trim())
          .filter(Boolean),
      );
      i += 1;
    } else if (arg.startsWith("--species=")) {
      speciesNames.push(
        ...arg
          .slice("--species=".length)
          .split(",")
          .map((name) => name.trim())
          .filter(Boolean),
      );
    } else {
      throw new Error(`Unbekanntes Argument: ${arg}`);
    }
  }
  if (model !== null && !model) {
    throw new Error("--model braucht einen Modellnamen");
  }
  if (!Number.isInteger(limit) || limit < 1) {
    throw new Error("--limit muss eine ganze Zahl >= 1 sein");
  }
  if (!Number.isInteger(offset) || offset < 0) {
    throw new Error("--offset muss eine ganze Zahl >= 0 sein");
  }
  return { limit, offset, dryRun, help, locales, model, speciesNames, blockScriptLeaks };
}

function printHelp() {
  console.log(`Übersetzung der deutschen Fruchtprofil-Texte

  npx tsx scripts/translate-species-profiles.ts --dry-run --locales en,pt --species "Plinia edulis,Abrus precatorius,Abelmoschus esculentus"
  npx tsx scripts/translate-species-profiles.ts --limit 50 --offset 0 --locales en

  --limit     Anzahl Fruchtarten (Standard: 50)
  --offset    Start in der Fruchtarten-Liste, sortiert nach scientific_name
  --species   Kommagetrennte scientific_name-Werte
  --locales   Zielsprachen, kommagetrennt: en, es, pt, fr, it, ja
  --model     Modellname; sonst OPENAI_MODEL bzw. Default gpt-4o
  --dry-run   Nur Terminal-Ausgabe, kein Schreibzugriff
  --block-script-leaks  Bricht ab, wenn Nicht-CJK-Texte CJK-Zeichen enthalten
`);
}

function sleep(ms: number) {
  return new Promise((resolveSleep) => setTimeout(resolveSleep, ms));
}

function requireEnv(names: string[]): string {
  for (const name of names) {
    const value = process.env[name]?.trim();
    if (value) return value;
  }
  throw new Error(`${names.join(" oder ")} fehlt in der Umgebung`);
}

function optionalEnv(name: string): string | null {
  const value = process.env[name]?.trim();
  return value ? value : null;
}

function resolveAiConfig(modelOverride?: string | null): AiConfig {
  const openaiKey = optionalEnv("OPENAI_API_KEY");
  if (openaiKey) {
    return {
      apiKey: openaiKey,
      baseUrl: (optionalEnv("OPENAI_BASE_URL") ?? "https://api.openai.com/v1").replace(/\/$/, ""),
      model: modelOverride ?? optionalEnv("OPENAI_MODEL") ?? DEFAULT_OPENAI_MODEL,
      provider: "openai",
    };
  }
  throw new Error("OPENAI_API_KEY fehlt in der Umgebung");
}

function retryWaitMs(response: Response, attempt: number): number {
  const retryAfter = response.headers.get("retry-after");
  if (retryAfter) {
    const seconds = Number(retryAfter);
    if (Number.isFinite(seconds) && seconds > 0) {
      return Math.min(60_000, Math.ceil(seconds * 1000));
    }
    const dateMs = Date.parse(retryAfter);
    if (Number.isFinite(dateMs)) {
      return Math.min(60_000, Math.max(1000, dateMs - Date.now()));
    }
  }
  return Math.min(30_000, 2000 * 2 ** attempt);
}

async function fetchWithRetry(
  url: string,
  init: RequestInit,
  attempt = 0,
): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
  } catch (err) {
    if (attempt + 1 < MAX_FETCH_ATTEMPTS) {
      const wait = Math.min(30_000, 2000 * 2 ** attempt);
      const message = err instanceof Error ? err.message : String(err);
      console.warn(`Netzwerkfehler für ${url}: ${message} · warte ${wait} ms`);
      await sleep(wait);
      return fetchWithRetry(url, init, attempt + 1);
    }
    throw err;
  }
  if (response.status === 429 && attempt + 1 < MAX_FETCH_ATTEMPTS) {
    const body = await response.clone().text();
    if (body.includes("credit_balance_exhausted") || body.includes("insufficient_quota")) {
      throw new Error(`KI HTTP 429: ${body.slice(0, 280)}`);
    }
    const wait = retryWaitMs(response, attempt);
    console.warn(`HTTP 429 für ${url} · warte ${wait} ms`);
    await sleep(wait);
    return fetchWithRetry(url, init, attempt + 1);
  }
  return response;
}

async function fetchAllRows<T>(
  load: (
    from: number,
    to: number,
  ) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
): Promise<T[]> {
  const rows: T[] = [];
  const pageSize = 1000;
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await load(from, from + pageSize - 1);
    if (error) throw new Error(error.message);
    const chunk = data ?? [];
    rows.push(...chunk);
    if (chunk.length < pageSize) break;
  }
  return rows;
}

async function loadInChunks<T>(
  ids: string[],
  load: (chunk: string[]) => Promise<T[]>,
): Promise<T[]> {
  const rows: T[] = [];
  for (let i = 0; i < ids.length; i += ID_IN_CHUNK) {
    rows.push(...(await load(ids.slice(i, i + ID_IN_CHUNK))));
  }
  return rows;
}

function hasText(value: string | null | undefined): boolean {
  return Boolean(value && value.trim());
}

function cleanText(value: unknown, maxLen: number): string | null {
  if (typeof value !== "string") return null;
  const text = value.replace(/\s+/g, " ").trim();
  if (!text) return null;
  return text.slice(0, maxLen);
}

function sourceTexts(profile: ProfileRow | undefined): TranslationDraft | null {
  if (!profile) return null;
  const draft = {} as TranslationDraft;
  for (const field of SOURCE_FIELDS) {
    const value = profile[field];
    if (!hasText(value)) return null;
    draft[field] = String(value).trim();
  }
  return draft;
}

function sourceHash(source: TranslationDraft): string {
  const payload = [HASH_VERSION, ...SOURCE_FIELDS.map((field) => source[field])].join("\u001f");
  return createHash("sha256").update(payload, "utf8").digest("hex");
}

function translationComplete(row: TranslationRow | undefined): boolean {
  if (!row) return false;
  return SOURCE_FIELDS.every((field) => hasText(row[field]));
}

function needsTranslation(
  existing: TranslationRow | undefined,
  hash: string,
): boolean {
  if (!existing || !translationComplete(existing)) return true;
  return existing.source_hash !== hash;
}

function preferredName(names: VernacularRow[], locale: string): string | null {
  const matches = names.filter(
    (row) => row.language_code.trim().toLowerCase().slice(0, 2) === locale,
  );
  const preferred = matches.find((row) => row.is_preferred) ?? matches[0];
  return preferred?.name ?? null;
}

function glossaryFor(locale: TargetLocale) {
  return GLOSSARY.map((entry) => ({
    de: entry.de,
    target: entry.values[locale],
  }));
}

function draftBlob(draft: TranslationDraft): string {
  return SOURCE_FIELDS.map((field) => draft[field]).join(" ");
}

function missingWarnings(
  source: TranslationDraft,
  draft: TranslationDraft,
  locale: TargetLocale,
): string[] {
  const sourceBlob = draftBlob(source);
  const targetBlob = draftBlob(draft);
  const missing: string[] = [];
  for (const rule of WARNING_RULES) {
    if (rule.source.test(sourceBlob) && !rule.target[locale].test(targetBlob)) {
      missing.push(rule.id);
    }
  }
  if (/\babrin\b/i.test(sourceBlob) && !/\babrin[ae]?\b/i.test(targetBlob)) {
    missing.push("abrin");
  }
  if (GAP_SOURCE.test(sourceBlob) && !GAP_TARGET[locale].test(targetBlob)) {
    missing.push("wissensluecke");
  }
  return missing;
}

function parseDraft(payload: unknown): TranslationDraft {
  if (!payload || typeof payload !== "object") {
    throw new Error("KI-Antwort ist kein JSON-Objekt");
  }
  const row = payload as Record<string, unknown>;
  const draft = {} as TranslationDraft;
  const missing: string[] = [];
  for (const field of SOURCE_FIELDS) {
    const text = cleanText(row[field], field === "flavor_notes" || field === "care_notes" ? 2400 : 1800);
    if (!text) missing.push(field);
    else draft[field] = text;
  }
  if (missing.length > 0) {
    throw new Error(`KI-Antwort unvollständig: ${missing.join(", ")}`);
  }
  return draft;
}

function extractJsonObject(text: string): unknown {
  const trimmed = text.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start >= 0 && end > start) {
      return JSON.parse(trimmed.slice(start, end + 1));
    }
    throw new Error("KI-Antwort enthält kein JSON");
  }
}

function localeName(locale: TargetLocale): string {
  switch (locale) {
    case "en":
      return "English";
    case "es":
      return "Spanish";
    case "pt":
      return "Portuguese";
    case "fr":
      return "French";
    case "it":
      return "Italian";
    case "ja":
      return "Japanese";
  }
}

function buildPromptMessages(
  locale: TargetLocale,
  context: Record<string, unknown>,
  retryHint?: string,
) {
  return [
    {
      role: "system",
      content:
        `You translate German fruit-encyclopedia entries into ${localeName(locale)}. ` +
        "Reply only with JSON containing best_use, prep_tip, flavor_notes, pairings_notes, pollination_notes and care_notes. " +
        "Translate faithfully. Do not add facts, uses, taste notes, care advice or pairings that are absent from the German source. " +
        "Keep knowledge gaps as knowledge gaps. Keep scientific names unchanged. " +
        "Keep toxin names such as Abrin unchanged. " +
        "Preserve the full force of warnings: if the German text says a plant is toxic or must not be eaten, the translation must say so with equal strength.",
    },
    {
      role: "user",
      content: JSON.stringify({
        task: `Translate the German master texts into ${localeName(locale)}.`,
        glossary: glossaryFor(locale),
        rules: [
          "Keep scientific names exactly as given.",
          "Prefer the supplied vernacular name of the target language when naming the plant.",
          "Do not soften, omit or hedge warnings that are explicit in German.",
          "Do not fill unknown details.",
          "Keep the same field structure and approximate length.",
        ],
        retry_hint: retryHint ?? null,
        species: context,
      }),
    },
  ];
}

async function translateDraft(
  ai: AiConfig,
  locale: TargetLocale,
  context: Record<string, unknown>,
  source: TranslationDraft,
): Promise<TranslationDraft> {
  const requestDraft = async (retryHint?: string) => {
    const response = await fetchWithRetry(`${ai.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${ai.apiKey}`,
        "Content-Type": "application/json",
        "User-Agent": USER_AGENT,
      },
      body: JSON.stringify({
        model: ai.model,
        temperature: 0.2,
        response_format: { type: "json_object" },
        messages: buildPromptMessages(locale, context, retryHint),
      }),
    });
    if (!response.ok) {
      const body = await response.text();
      throw new Error(`KI HTTP ${response.status}: ${body.slice(0, 280)}`);
    }
    const payload = (await response.json()) as {
      choices?: { message?: { content?: string | null } }[];
    };
    const content = payload.choices?.[0]?.message?.content;
    if (!content) throw new Error("KI-Antwort ohne Inhalt");
    return parseDraft(extractJsonObject(content));
  };

  let draft: TranslationDraft;
  try {
    draft = await requestDraft();
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    draft = await requestDraft(
      `The previous translation was incomplete (${message}). Return all six fields and keep warnings and knowledge gaps intact.`,
    );
  }

  const missing = missingWarnings(source, draft, locale);
  if (missing.length === 0) return draft;
  draft = await requestDraft(
    `The previous translation weakened or dropped required content: ${missing.join(", ")}. Restore the original warning strength and keep knowledge gaps explicit.`,
  );
  const stillMissing = missingWarnings(source, draft, locale);
  if (stillMissing.length > 0) {
    throw new Error(
      `Warnhinweis- oder Lücken-Treue verletzt: ${stillMissing.join(", ")}\n${JSON.stringify(draft, null, 2)}`,
    );
  }
  return draft;
}

async function translationsTableExists(sb: SupabaseClient): Promise<boolean> {
  const { error } = await sb.from("species_profile_translations").select("species_id").limit(1);
  return !error;
}

async function loadFruitTargets(sb: SupabaseClient): Promise<SpeciesRow[]> {
  const profiles = await fetchAllRows<{ species_id: string }>((from, to) =>
    sb
      .from("species_profiles")
      .select("species_id")
      .contains("used_parts", ["fruit"])
      .order("species_id", { ascending: true })
      .range(from, to),
  );
  const ids = profiles.map((row) => row.species_id);
  const species: SpeciesRow[] = [];
  for (let i = 0; i < ids.length; i += ID_IN_CHUNK) {
    const chunk = ids.slice(i, i + ID_IN_CHUNK);
    const { data, error } = await sb
      .from("species")
      .select("id, scientific_name, is_accepted")
      .in("id", chunk)
      .eq("is_accepted", true);
    if (error) throw new Error(`Arten laden fehlgeschlagen: ${error.message}`);
    for (const row of data ?? []) {
      species.push({
        id: row.id as string,
        scientific_name: row.scientific_name as string,
      });
    }
  }
  species.sort(
    (a, b) =>
      a.scientific_name.localeCompare(b.scientific_name, "en") || a.id.localeCompare(b.id),
  );
  return species;
}

async function main() {
  loadEnvFiles();
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    printHelp();
    return;
  }

  const sb = createClient(
    requireEnv(["SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_URL"]),
    requireEnv(["SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_SECRET_KEY"]),
    { auth: { persistSession: false, autoRefreshToken: false } },
  );

  const tableReady = await translationsTableExists(sb);
  if (!tableReady && !options.dryRun) {
    throw new Error(
      "species_profile_translations fehlt. Bitte supabase/migrations/013_species_profile_translations.sql anwenden.",
    );
  }
  if (!tableReady && options.dryRun) {
    console.warn(
      "species_profile_translations fehlt noch; Dry-Run liest nur den deutschen Master.",
    );
  }

  const ai = resolveAiConfig(options.model);
  const targets = await loadFruitTargets(sb);
  let species: SpeciesRow[];
  if (options.speciesNames.length > 0) {
    const wanted = new Map(
      targets.map((row) => [row.scientific_name.toLowerCase(), row] as const),
    );
    species = [];
    for (const name of options.speciesNames) {
      const match = wanted.get(name.toLowerCase());
      if (!match) throw new Error(`Fruchtart nicht gefunden: ${name}`);
      species.push(match);
    }
  } else {
    species = targets.slice(options.offset, options.offset + options.limit);
  }

  console.log(
    `${options.dryRun ? "Dry-run" : "Schreiben"} · ${species.length} von ${targets.length} Fruchtarten · ` +
      `${options.speciesNames.length > 0 ? `Arten ${options.speciesNames.join(", ")}` : `offset ${options.offset} · limit ${options.limit}`} · ` +
      `Sprachen ${options.locales.join(",")} · Modell ${ai.provider}:${ai.model}`,
  );

  if (species.length === 0) {
    console.log("Keine Arten in diesem Fenster.");
    return;
  }

  const speciesIds = species.map((row) => row.id);
  const [profiles, vernaculars, translations] = await Promise.all([
    loadInChunks(speciesIds, async (chunk) => {
      const { data, error } = await sb
        .from("species_profiles")
        .select(
          "species_id, best_use, prep_tip, flavor_notes, pairings_notes, pollination_notes, care_notes",
        )
        .in("species_id", chunk);
      if (error) throw new Error(error.message);
      return (data ?? []) as ProfileRow[];
    }),
    loadInChunks(speciesIds, async (chunk) => {
      const { data, error } = await sb
        .from("vernacular_names")
        .select("species_id, name, language_code, is_preferred")
        .in("species_id", chunk);
      if (error) throw new Error(error.message);
      return (data ?? []) as VernacularRow[];
    }),
    tableReady
      ? loadInChunks(speciesIds, async (chunk) => {
          const { data, error } = await sb
            .from("species_profile_translations")
            .select(
              "species_id, locale, source_hash, best_use, prep_tip, flavor_notes, pairings_notes, pollination_notes, care_notes",
            )
            .in("species_id", chunk)
            .in("locale", options.locales);
          if (error) throw new Error(error.message);
          return (data ?? []) as TranslationRow[];
        })
      : Promise.resolve([] as TranslationRow[]),
  ]);

  const profileById = new Map(profiles.map((row) => [row.species_id, row]));
  const namesBySpecies = new Map<string, VernacularRow[]>();
  for (const row of vernaculars) {
    const list = namesBySpecies.get(row.species_id) ?? [];
    list.push(row);
    namesBySpecies.set(row.species_id, list);
  }
  const translationByKey = new Map(
    translations.map((row) => [`${row.species_id}:${row.locale}`, row] as const),
  );

  let skippedCurrent = 0;
  let skippedIncomplete = 0;
  let drafted = 0;
  let written = 0;
  let failed = 0;

  for (const [speciesIndex, row] of species.entries()) {
    const source = sourceTexts(profileById.get(row.id));
    if (!source) {
      skippedIncomplete += 1;
      console.log(`skip incomplete · ${row.scientific_name}`);
      continue;
    }
    const hash = sourceHash(source);
    const names = namesBySpecies.get(row.id) ?? [];

    for (const [localeIndex, locale] of options.locales.entries()) {
      const existing = translationByKey.get(`${row.id}:${locale}`);
      if (!needsTranslation(existing, hash) && !options.dryRun) {
        skippedCurrent += 1;
        console.log(`skip current · ${row.scientific_name} · ${locale}`);
        continue;
      }
      if (!needsTranslation(existing, hash) && options.dryRun) {
        console.log(
          `vorschau · ${row.scientific_name} · ${locale}: vorhandene Übersetzung bleibt beim Live-Lauf unangetastet`,
        );
      }

      try {
        const draft = await translateDraft(
          ai,
          locale,
          {
            scientific_name: row.scientific_name,
            vernacular_target: preferredName(names, locale),
            vernacular_de: preferredName(names, "de"),
            vernacular_en: preferredName(names, "en"),
            source_hash: hash,
            german: source,
          },
          source,
        );
        const guarded = guardRecordTexts(row.id, locale, draft as Record<string, unknown>, [
          "best_use",
          "prep_tip",
          "flavor_notes",
          "pairings_notes",
          "pollination_notes",
          "care_notes",
        ]);
        const leaks = detectScriptLeaks(row.id, locale, {
          best_use: draft.best_use,
          prep_tip: draft.prep_tip,
          flavor_notes: draft.flavor_notes,
          pairings_notes: draft.pairings_notes,
          pollination_notes: draft.pollination_notes,
          care_notes: draft.care_notes,
        });
        reportScriptLeaks(leaks, {
          block: options.blockScriptLeaks,
          label: "script-guard",
        });
        const payload = {
          species_id: row.id,
          locale,
          ...draft,
          ...guarded.record,
          source_hash: hash,
          translation_source: `ai:${ai.provider}:${ai.model}:${locale}`,
          needs_review: true,
        };
        drafted += 1;
        console.log(
          `${options.dryRun ? "würde schreiben" : "entwurf"} · ${row.scientific_name} · ${locale}\n` +
            JSON.stringify(payload, null, 2),
        );
        if (!options.dryRun) {
          const { error } = await sb.from("species_profile_translations").upsert(payload, {
            onConflict: "species_id,locale",
          });
          if (error) throw new Error(error.message);
          written += 1;
        }
      } catch (err) {
        failed += 1;
        const message = err instanceof Error ? err.message : String(err);
        console.error(`fehler · ${row.scientific_name} · ${locale} · ${message}`);
      }

      const moreLocales = localeIndex + 1 < options.locales.length;
      const moreSpecies = speciesIndex + 1 < species.length;
      if (moreLocales || moreSpecies) await sleep(AI_SLEEP_MS);
    }
  }

  console.log(
    `fertig · entwürfe ${drafted} · geschrieben ${written} · ` +
      `aktuell ${skippedCurrent} · unvollständig ${skippedIncomplete} · fehler ${failed}`,
  );
  if (failed > 0) process.exitCode = 1;
}

main().catch((err) => {
  const message = err instanceof Error ? err.message : String(err);
  console.error(message);
  process.exit(1);
});
