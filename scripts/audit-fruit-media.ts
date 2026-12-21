/**
 * Vision-Audit bestehender Fruchtfotos.
 * Liest species_media, bewertet jedes Bild und schreibt species_media_audit.
 * Bilder mit fruit_score < 60 oder herbarium_sheet werden needs_replacement,
 * vorhandene Medien bleiben unverändert.
 *
 *   npx tsx scripts/audit-fruit-media.ts --dry-run --limit 10
 *   npx tsx scripts/audit-fruit-media.ts --only-unchecked --limit 25 --offset 0
 *   npx tsx scripts/audit-fruit-media.ts --candidates --only-unchecked --limit 25
 *
 * Vorher supabase/migrations/009_species_media_audit.sql anwenden.
 * Env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY,
 *      OPENAI_API_KEY oder XAI_API_KEY / GROQ_API_KEY / OPENROUTER_API_KEY
 */

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const DEFAULT_LIMIT = 25;
const VISION_SLEEP_MS = 900;
const MAX_FETCH_ATTEMPTS = 6;
const DOWNLOAD_MAX_ATTEMPTS = 2;
const DOWNLOAD_RETRY_MS = 2000;
const FETCH_TIMEOUT_MS = 60_000;
const DOWNLOAD_TIMEOUT_MS = 20_000;
const ID_IN_CHUNK = 50;
const PHOTO_MEDIA_TYPES = ["fruit", "image", "illustration"] as const;
const USER_AGENT = "Fruitimap/0.1 (fruit-media vision audit; educational catalog)";
const FRUIT_SCORE_MIN = 60;
const HERBARIUM_HOSTS = [
  "sweetgum.nybg.org",
  "nybg.org",
  "images.data.kew.org",
  "specimens.kew.org",
  "iiif.rbge.org.uk",
  "collections.nmnh.si.edu",
  "oxalis.br.fgov.be",
  "plant.depo.msu.ru",
  "mediaphoto.mnhn.fr",
  "openherbarium.org",
  "tcdherbarium.org",
  "coicatalogue.uc.pt",
  "data.nhm.ac.uk",
  "media-service.nrm.se",
  "medialib.naturalis.nl",
  "herbariovirtualreflora.jbrj.gov.br",
  "jbrj.gov.br",
  "bellatlas.umn.edu",
  "bellatlas-images.s3.msi.umn.edu",
  "ifpindia.org",
  "midwestherbaria.org",
  "sernecportal.org",
  "swbiodiversity.org",
  "portal.torcherbaria.org",
  "idigbio.org",
];
const HERBARIUM_URL_RE =
  /herbarium|herbario|herbier|virtual.?herb|herbariovirtual|openherbarium|tcdherbarium|\/science\/vh\/|\/herb\/iiif\/|specimens\.kew\.org/i;

const CATEGORIES = [
  "fruit_close_up",
  "fruit_on_tree",
  "cut_fruit",
  "flower",
  "foliage_branch",
  "bark_trunk",
  "herbarium_sheet",
  "habitat_landscape",
  "other",
] as const;

type AuditCategory = (typeof CATEGORIES)[number];

type CliOptions = {
  limit: number;
  offset: number;
  dryRun: boolean;
  onlyUnchecked: boolean;
  candidates: boolean;
  onlyCandidates: boolean;
  listOnly: boolean;
  help: boolean;
};

type MediaRow = {
  id: string;
  species_id: string;
  url: string;
  media_type: string;
  caption: string | null;
  source_url: string | null;
  source_name: string | null;
  scientific_name: string;
};

type AuditRow = {
  id: string;
  species_id: string;
  media_id: string | null;
  image_url: string;
  status: string;
  candidate_caption: string | null;
  candidate_source_url: string | null;
};

type VisionResult = {
  category: AuditCategory;
  fruit_score: number;
  is_herbarium_or_specimen: boolean;
};

type AiConfig = {
  apiKey: string;
  baseUrl: string;
  model: string;
  provider: string;
};

type WorkItem = {
  kind: "media" | "candidate";
  speciesId: string;
  mediaId: string | null;
  auditId: string | null;
  imageUrl: string;
  sourceUrl: string | null;
  sourceName: string | null;
  scientificName: string;
  caption: string | null;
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

function parseArgs(argv: string[]): CliOptions {
  let limit = DEFAULT_LIMIT;
  let offset = 0;
  let dryRun = false;
  let onlyUnchecked = false;
  let candidates = false;
  let onlyCandidates = false;
  let listOnly = false;
  let help = false;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = argv[i + 1];
    if (arg === "--help" || arg === "-h") help = true;
    else if (arg === "--dry-run") dryRun = true;
    else if (arg === "--only-unchecked") onlyUnchecked = true;
    else if (arg === "--candidates") candidates = true;
    else if (arg === "--only-candidates") {
      onlyCandidates = true;
      candidates = true;
    } else if (arg === "--list-only") listOnly = true;
    else if (arg === "--limit" && next) {
      limit = Number(next);
      i += 1;
    } else if (arg.startsWith("--limit=")) {
      limit = Number(arg.slice("--limit=".length));
    } else if (arg === "--offset" && next) {
      offset = Number(next);
      i += 1;
    } else if (arg.startsWith("--offset=")) {
      offset = Number(arg.slice("--offset=".length));
    } else {
      throw new Error(`Unbekanntes Argument: ${arg}`);
    }
  }
  if (!Number.isInteger(limit) || limit < 1) {
    throw new Error("--limit muss eine ganze Zahl >= 1 sein");
  }
  if (!Number.isInteger(offset) || offset < 0) {
    throw new Error("--offset muss eine ganze Zahl >= 0 sein");
  }
  return {
    limit,
    offset,
    dryRun,
    onlyUnchecked,
    candidates,
    onlyCandidates,
    listOnly,
    help,
  };
}

function printHelp() {
  console.log(`Vision-Audit für Fruchtfotos

  npx tsx scripts/audit-fruit-media.ts --dry-run --limit 10
  npx tsx scripts/audit-fruit-media.ts --only-unchecked --limit 25 --offset 0
  npx tsx scripts/audit-fruit-media.ts --candidates --only-unchecked --limit 25

  --limit            Anzahl Bilder (Standard: 25)
  --offset           Start in der sortierten Medienliste
  --only-unchecked   Bereits geprüfte Einträge überspringen, Fehler erneut versuchen
  --candidates       Zusätzlich Kandidaten aus der Audit-Queue prüfen
  --only-candidates  Nur die Kandidaten-Queue prüfen
  --list-only        Nur laden und auflisten, ohne Vision-Aufruf
  --dry-run          Vision ausführen, aber nichts in die Audit-Tabelle schreiben

  Bekannte Herbarium-Hosts wie sweetgum.nybg.org werden ohne Download und ohne Vision
  direkt als needs_replacement / herbarium_sheet markiert.
  Bild-Downloads: höchstens ein Retry nach 2s.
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

function resolveAiConfig(): AiConfig {
  const visionModel = optionalEnv("VISION_MODEL");
  const openaiKey = optionalEnv("OPENAI_API_KEY");
  if (openaiKey) {
    return {
      apiKey: openaiKey,
      baseUrl: (optionalEnv("OPENAI_BASE_URL") ?? "https://api.openai.com/v1").replace(/\/$/, ""),
      model: visionModel ?? optionalEnv("OPENAI_VISION_MODEL") ?? "gpt-4o-mini",
      provider: "openai",
    };
  }
  const xaiKey = optionalEnv("XAI_API_KEY");
  if (xaiKey) {
    return {
      apiKey: xaiKey,
      baseUrl: (optionalEnv("XAI_BASE_URL") ?? "https://api.x.ai/v1").replace(/\/$/, ""),
      model: visionModel ?? optionalEnv("XAI_VISION_MODEL") ?? "grok-2-vision-latest",
      provider: "xai",
    };
  }
  const groqKey = optionalEnv("GROQ_API_KEY");
  if (groqKey) {
    return {
      apiKey: groqKey,
      baseUrl: (optionalEnv("GROQ_BASE_URL") ?? "https://api.groq.com/openai/v1").replace(/\/$/, ""),
      model:
        visionModel ??
        optionalEnv("GROQ_VISION_MODEL") ??
        "meta-llama/llama-4-scout-17b-16e-instruct",
      provider: "groq",
    };
  }
  const openrouterKey = optionalEnv("OPENROUTER_API_KEY");
  if (openrouterKey) {
    return {
      apiKey: openrouterKey,
      baseUrl: (optionalEnv("OPENROUTER_BASE_URL") ?? "https://openrouter.ai/api/v1").replace(
        /\/$/,
        "",
      ),
      model: visionModel ?? optionalEnv("OPENROUTER_VISION_MODEL") ?? "openai/gpt-4o-mini",
      provider: "openrouter",
    };
  }
  throw new Error(
    "Kein KI-Schlüssel gefunden. Setze OPENAI_API_KEY, XAI_API_KEY, GROQ_API_KEY oder OPENROUTER_API_KEY.",
  );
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
  if ((response.status === 429 || response.status >= 500) && attempt + 1 < MAX_FETCH_ATTEMPTS) {
    const wait = retryWaitMs(response, attempt);
    console.warn(`HTTP ${response.status} für ${url} · warte ${wait} ms`);
    await sleep(wait);
    return fetchWithRetry(url, init, attempt + 1);
  }
  return response;
}

async function fetchImageWithShortRetry(
  url: string,
  init: RequestInit,
  attempt = 0,
): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(url, {
      ...init,
      signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (attempt + 1 < DOWNLOAD_MAX_ATTEMPTS) {
      console.warn(`Bild-Download fehlgeschlagen für ${url}: ${message} · warte ${DOWNLOAD_RETRY_MS} ms`);
      await sleep(DOWNLOAD_RETRY_MS);
      return fetchImageWithShortRetry(url, init, attempt + 1);
    }
    throw err;
  }
  if ((response.status === 429 || response.status >= 500) && attempt + 1 < DOWNLOAD_MAX_ATTEMPTS) {
    console.warn(`Bild-Download HTTP ${response.status} für ${url} · warte ${DOWNLOAD_RETRY_MS} ms`);
    await sleep(DOWNLOAD_RETRY_MS);
    return fetchImageWithShortRetry(url, init, attempt + 1);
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

function isUsableImageUrl(url: string | null | undefined): boolean {
  const trimmed = (url ?? "").trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function hostnameOf(url: string | null | undefined): string | null {
  const trimmed = (url ?? "").trim();
  if (!trimmed) return null;
  try {
    return new URL(trimmed).hostname.toLowerCase();
  } catch {
    return null;
  }
}

function hostMatches(hostname: string, known: string): boolean {
  return hostname === known || hostname.endsWith(`.${known}`);
}

function isKnownHerbariumSource(...parts: Array<string | null | undefined>): boolean {
  for (const part of parts) {
    const value = (part ?? "").trim();
    if (!value) continue;
    if (HERBARIUM_URL_RE.test(value)) return true;
    const hostname = hostnameOf(value);
    if (hostname && HERBARIUM_HOSTS.some((host) => hostMatches(hostname, host))) return true;
  }
  return false;
}

function herbariumShortcutResult(): VisionResult {
  return {
    category: "herbarium_sheet",
    fruit_score: 0,
    is_herbarium_or_specimen: true,
  };
}

function previewImageUrl(url: string): string {
  return url
    .replace(/\/(square|small|medium|large|original)\.(jpe?g|png|gif|webp)(\?.*)?$/i, "/medium.$2$3");
}

function extractJsonObject(text: string): unknown {
  const trimmed = text.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const start = trimmed.indexOf("{");
    const end = trimmed.lastIndexOf("}");
    if (start >= 0 && end > start) return JSON.parse(trimmed.slice(start, end + 1));
    throw new Error("Vision-Antwort enthält kein JSON");
  }
}

function parseVisionResult(payload: unknown): VisionResult {
  if (!payload || typeof payload !== "object") {
    throw new Error("Vision-Antwort ist kein JSON-Objekt");
  }
  const row = payload as Record<string, unknown>;
  const category = String(row.category ?? "").trim() as AuditCategory;
  if (!CATEGORIES.includes(category)) {
    throw new Error(`Unbekannte category: ${String(row.category ?? "")}`);
  }
  const scoreRaw = typeof row.fruit_score === "number" ? row.fruit_score : Number(row.fruit_score);
  if (!Number.isFinite(scoreRaw)) {
    throw new Error("fruit_score fehlt oder ist keine Zahl");
  }
  const fruitScore = Math.max(0, Math.min(100, Math.round(scoreRaw)));
  const herbarium =
    row.is_herbarium_or_specimen === true ||
    row.is_herbarium_or_specimen === "true" ||
    category === "herbarium_sheet";
  return {
    category,
    fruit_score: fruitScore,
    is_herbarium_or_specimen: Boolean(herbarium),
  };
}

function statusForResult(kind: WorkItem["kind"], result: VisionResult): string {
  const needsReplacement =
    result.fruit_score < FRUIT_SCORE_MIN ||
    result.category === "herbarium_sheet" ||
    result.is_herbarium_or_specimen;
  if (kind === "candidate") {
    return needsReplacement ? "candidate_rejected" : "candidate_ok";
  }
  return needsReplacement ? "needs_replacement" : "ok";
}

async function ensureAuditTable(sb: SupabaseClient) {
  const probe = await sb.from("species_media_audit").select("id").limit(1);
  if (probe.error) {
    throw new Error(
      `Audit-Tabelle fehlt oder ist nicht erreichbar: ${probe.error.message}. ` +
        "Bitte supabase/migrations/009_species_media_audit.sql anwenden.",
    );
  }
}

async function loadCheckedMediaIds(sb: SupabaseClient): Promise<Set<string>> {
  const rows = await fetchAllRows<{ media_id: string | null; status: string }>((from, to) =>
    sb
      .from("species_media_audit")
      .select("media_id, status")
      .not("media_id", "is", null)
      .in("status", ["ok", "needs_replacement"])
      .range(from, to),
  );
  return new Set(rows.map((row) => row.media_id).filter((id): id is string => Boolean(id)));
}

async function loadPhotoMedia(sb: SupabaseClient): Promise<MediaRow[]> {
  const media = await fetchAllRows<{
    id: string;
    species_id: string;
    url: string;
    media_type: string;
    caption: string | null;
    source_url: string | null;
    source_name: string | null;
  }>((from, to) =>
    sb
      .from("species_media")
      .select("id, species_id, url, media_type, caption, source_url, source_name")
      .in("media_type", [...PHOTO_MEDIA_TYPES])
      .order("id", { ascending: true })
      .range(from, to),
  );

  const speciesIds = [...new Set(media.map((row) => row.species_id))];
  const names = new Map<string, string>();
  for (let i = 0; i < speciesIds.length; i += ID_IN_CHUNK) {
    const chunk = speciesIds.slice(i, i + ID_IN_CHUNK);
    const { data, error } = await sb.from("species").select("id, scientific_name").in("id", chunk);
    if (error) throw new Error(`Arten laden fehlgeschlagen: ${error.message}`);
    for (const row of data ?? []) {
      names.set(row.id as string, row.scientific_name as string);
    }
  }

  return media
    .filter((row) => isUsableImageUrl(row.url))
    .map((row) => ({
      ...row,
      scientific_name: names.get(row.species_id) ?? row.species_id,
    }));
}

async function loadCandidateQueue(sb: SupabaseClient, onlyUnchecked: boolean): Promise<WorkItem[]> {
  const rows = await fetchAllRows<AuditRow & { species?: { scientific_name?: string } | null }>(
    (from, to) => {
      let query = sb
        .from("species_media_audit")
        .select("id, species_id, media_id, image_url, status, candidate_caption, candidate_source_url")
        .is("media_id", null)
        .order("created_at", { ascending: true })
        .order("id", { ascending: true });
      if (onlyUnchecked) query = query.in("status", ["candidate", "error"]);
      else query = query.in("status", ["candidate", "candidate_ok", "candidate_rejected", "error"]);
      return query.range(from, to);
    },
  );

  const speciesIds = [...new Set(rows.map((row) => row.species_id))];
  const names = new Map<string, string>();
  for (let i = 0; i < speciesIds.length; i += ID_IN_CHUNK) {
    const chunk = speciesIds.slice(i, i + ID_IN_CHUNK);
    const { data, error } = await sb.from("species").select("id, scientific_name").in("id", chunk);
    if (error) throw new Error(`Arten laden fehlgeschlagen: ${error.message}`);
    for (const row of data ?? []) {
      names.set(row.id as string, row.scientific_name as string);
    }
  }

  return rows
    .filter((row) => isUsableImageUrl(row.image_url))
    .map((row) => ({
      kind: "candidate" as const,
      speciesId: row.species_id,
      mediaId: null,
      auditId: row.id,
      imageUrl: row.image_url,
      sourceUrl: row.candidate_source_url,
      sourceName: null,
      scientificName: names.get(row.species_id) ?? row.species_id,
      caption: row.candidate_caption,
    }));
}

async function downloadAsDataUrl(url: string): Promise<string> {
  const response = await fetchImageWithShortRetry(url, {
    headers: { "User-Agent": USER_AGENT, Accept: "image/*" },
  });
  if (!response.ok) {
    throw new Error(`Bild-Download HTTP ${response.status}`);
  }
  const mime = response.headers.get("content-type")?.split(";")[0]?.trim() || "image/jpeg";
  if (!mime.startsWith("image/")) {
    throw new Error(`Unerwarteter Bildtyp ${mime}`);
  }
  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.byteLength > 8_000_000) {
    throw new Error("Bild ist größer als 8 MB");
  }
  return `data:${mime};base64,${buffer.toString("base64")}`;
}

async function classifyImage(
  ai: AiConfig,
  item: WorkItem,
  imageRef: string,
): Promise<{ result: VisionResult; raw: unknown }> {
  const response = await fetchWithRetry(`${ai.baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${ai.apiKey}`,
      "Content-Type": "application/json",
      "User-Agent": USER_AGENT,
    },
    body: JSON.stringify({
      model: ai.model,
      temperature: 0,
      response_format: { type: "json_object" },
      messages: [
        {
          role: "system",
          content:
            "You classify botanical photographs for a fruit encyclopedia. " +
            "Reply with JSON only, no markdown. " +
            "category must be one of: fruit_close_up, fruit_on_tree, cut_fruit, flower, " +
            "foliage_branch, bark_trunk, herbarium_sheet, habitat_landscape, other. " +
            "fruit_score is an integer 0-100 for how clearly the image shows the edible fruit. " +
            "is_herbarium_or_specimen is true for pressed sheets, dried herbarium material, " +
            "museum specimens, or labeled collection sheets.",
        },
        {
          role: "user",
          content: [
            {
              type: "text",
              text: JSON.stringify({
                scientific_name: item.scientificName,
                caption: item.caption,
                task: "Classify the image and score fruit visibility.",
              }),
            },
            {
              type: "image_url",
              image_url: { url: imageRef },
            },
          ],
        },
      ],
    }),
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(`Vision HTTP ${response.status}: ${body.slice(0, 280)}`);
  }
  const payload = (await response.json()) as {
    choices?: { message?: { content?: string | null } }[];
  };
  const content = payload.choices?.[0]?.message?.content;
  if (!content) throw new Error("Vision-Antwort ohne Inhalt");
  const raw = extractJsonObject(content);
  return { result: parseVisionResult(raw), raw };
}

async function classifyWithFallback(ai: AiConfig, item: WorkItem) {
  const preview = previewImageUrl(item.imageUrl);
  try {
    return await classifyImage(ai, item, preview);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (!/Vision HTTP 400|invalid.*image|unable to download|Timeout/i.test(message)) {
      throw err;
    }
    console.warn(`Vision-URL fehlgeschlagen · lade Bild herunter · ${item.scientificName}`);
    const dataUrl = await downloadAsDataUrl(preview);
    return classifyImage(ai, item, dataUrl);
  }
}

async function writeAudit(
  sb: SupabaseClient,
  item: WorkItem,
  payload: Record<string, unknown>,
) {
  if (item.kind === "candidate" && item.auditId) {
    const updated = await sb.from("species_media_audit").update(payload).eq("id", item.auditId);
    if (updated.error) throw new Error(updated.error.message);
    return;
  }
  if (item.mediaId) {
    const existing = await sb
      .from("species_media_audit")
      .select("id")
      .eq("media_id", item.mediaId)
      .maybeSingle();
    if (existing.error) throw new Error(existing.error.message);
    if (existing.data?.id) {
      const updated = await sb
        .from("species_media_audit")
        .update(payload)
        .eq("id", existing.data.id);
      if (updated.error) throw new Error(updated.error.message);
      return;
    }
  }
  const inserted = await sb.from("species_media_audit").insert(payload);
  if (inserted.error) throw new Error(inserted.error.message);
}

async function markError(
  sb: SupabaseClient,
  item: WorkItem,
  message: string,
  dryRun: boolean,
) {
  if (dryRun) return;
  await writeAudit(sb, item, {
    species_id: item.speciesId,
    media_id: item.mediaId,
    image_url: item.imageUrl,
    status: "error",
    error_message: message.slice(0, 500),
    checked_at: new Date().toISOString(),
  });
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
  const needsAuditTable =
    !options.listOnly || options.onlyUnchecked || options.candidates || options.onlyCandidates;
  if (needsAuditTable) await ensureAuditTable(sb);

  const work: WorkItem[] = [];
  if (!options.onlyCandidates) {
    const media = await loadPhotoMedia(sb);
    const checked = options.onlyUnchecked ? await loadCheckedMediaIds(sb) : new Set<string>();
    const pending = media.filter((row) => !checked.has(row.id));
    for (const row of pending) {
      work.push({
        kind: "media",
        speciesId: row.species_id,
        mediaId: row.id,
        auditId: null,
        imageUrl: row.url,
        sourceUrl: row.source_url,
        sourceName: row.source_name,
        scientificName: row.scientific_name,
        caption: row.caption,
      });
    }
  }
  if (options.candidates) {
    work.push(...(await loadCandidateQueue(sb, options.onlyUnchecked || options.onlyCandidates)));
  }

  const batch = work.slice(options.offset, options.offset + options.limit);
  console.log(
    `Audit · ${batch.length} von ${work.length} Einträgen · Offset ${options.offset}` +
      `${options.onlyUnchecked ? " · only-unchecked" : ""}` +
      `${options.candidates ? " · candidates" : ""}` +
      `${options.dryRun ? " · dry-run" : ""}`,
  );

  if (options.listOnly) {
    for (const item of batch) {
      console.log(`${item.kind} · ${item.scientificName} · ${item.imageUrl}`);
    }
    return;
  }

  const needsVision = batch.some(
    (item) => !isKnownHerbariumSource(item.imageUrl, item.sourceUrl, item.sourceName, item.caption),
  );
  const ai = needsVision ? resolveAiConfig() : null;
  if (ai) console.log(`Vision · ${ai.provider} · ${ai.model}`);
  else console.log("Vision · übersprungen · nur bekannte Herbarium-URLs");

  let ok = 0;
  let replace = 0;
  let failed = 0;
  let skippedHerbarium = 0;
  for (let index = 0; index < batch.length; index += 1) {
    const item = batch[index];
    let usedVision = false;
    try {
      const herbariumHit = isKnownHerbariumSource(
        item.imageUrl,
        item.sourceUrl,
        item.sourceName,
        item.caption,
      );
      const classified = herbariumHit
        ? {
            result: herbariumShortcutResult(),
            raw: {
              shortcut: "known_herbarium_host",
              image_url: item.imageUrl,
              source_url: item.sourceUrl,
            },
          }
        : await classifyWithFallback(ai as AiConfig, item);
      if (herbariumHit) skippedHerbarium += 1;
      else usedVision = true;
      const { result, raw } = classified;
      const status = statusForResult(item.kind, result);
      if (status === "ok" || status === "candidate_ok") ok += 1;
      else replace += 1;
      console.log(
        `${status} · ${item.scientificName} · ${result.category} · ` +
          `score ${result.fruit_score} · herbarium ${result.is_herbarium_or_specimen}` +
          `${herbariumHit ? " · herbarium-host" : ""}`,
      );
      if (!options.dryRun) {
        await writeAudit(sb, item, {
          species_id: item.speciesId,
          media_id: item.mediaId,
          image_url: item.imageUrl,
          category: result.category,
          fruit_score: result.fruit_score,
          is_herbarium_or_specimen: result.is_herbarium_or_specimen,
          status,
          checked_at: new Date().toISOString(),
          error_message: null,
          model: herbariumHit ? "herbarium-host" : `${ai?.provider}:${ai?.model}`,
          raw_result: raw,
        });
      }
    } catch (err) {
      failed += 1;
      const message = err instanceof Error ? err.message : String(err);
      console.error(`fehler · ${item.scientificName} · ${message}`);
      try {
        await markError(sb, item, message, options.dryRun);
      } catch (writeErr) {
        const writeMessage = writeErr instanceof Error ? writeErr.message : String(writeErr);
        console.error(`Audit-Fehlerstatus konnte nicht gespeichert werden: ${writeMessage}`);
      }
    }
    if (usedVision && index + 1 < batch.length) await sleep(VISION_SLEEP_MS);
  }

  console.log(
    `fertig · ok ${ok} · ersetzen/ablehnen ${replace} · herbarium-host ${skippedHerbarium} · fehler ${failed}` +
      `${options.dryRun ? " · dry-run" : ""}`,
  );
  if (failed > 0) process.exitCode = 1;
}

main().catch((err) => {
  const message = err instanceof Error ? err.message : String(err);
  console.error(message);
  process.exitCode = 1;
});
