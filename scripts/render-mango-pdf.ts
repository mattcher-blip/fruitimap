/**
 * Rendert aus dem Mango-Pilotdatensatz eine 3:4-Vorschau.
 * Liest dieselbe Quelle wie die App-Seiten: build/book-pilot/mango.json
 *
 *   npx tsx scripts/export-mango-pilot.ts
 *   npx tsx scripts/render-mango-pdf.ts
 *
 * Schreibt build/book-pilot/out/mango-preview.html und manifest.json.
 * PDF- und WebP-Ziele bleiben als Schnittstelle erhalten.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  MANGO_BOOK_ASSETS,
  MANGO_PENDING_ASSET,
  MANGO_PILOT_JSON,
  MANGO_PILOT_OUT,
  MANGO_PILOT_SCHEMA,
  MANGO_PREVIEW_HTML,
  MANGO_TEXT_LIMITS,
  type MangoLengthCheck,
  type MangoPilotExport,
  type MangoPilotPage,
  type MangoRenderResult,
  type MangoSlotAsset,
  type MangoTextLimitKey,
  type MangoTextOverflow,
} from "./mango-pilot-schema";

const FIELD_LIMITS: Record<string, MangoTextLimitKey> = {
  title: "title",
  latin: "latin",
  hook: "hook",
  overview: "overview",
  culinary: "culinary",
  taste: "taste",
  cutNote: "cutNote",
  seedNote: "seedNote",
  juice: "juice",
  preserve: "preserve",
  prep: "prep",
  pairings: "pairings",
  warning: "warning",
  origin: "origin",
  garden: "garden",
  usda: "usda",
  growth: "growth",
  use: "use",
  raw: "raw",
  caption: "caption",
  credit: "credit",
  cultivarName: "cultivarName",
};

export function loadMangoPilot(
  jsonPath = resolve(process.cwd(), MANGO_PILOT_JSON),
): MangoPilotExport {
  if (!existsSync(jsonPath)) {
    throw new Error(
      `Pilotdatei fehlt: ${MANGO_PILOT_JSON}. Zuerst scripts/export-mango-pilot.ts ausführen.`,
    );
  }
  const payload = JSON.parse(readFileSync(jsonPath, "utf8")) as MangoPilotExport;
  if (payload.schema !== MANGO_PILOT_SCHEMA) {
    throw new Error(`Unerwartetes Schema: ${payload.schema}`);
  }
  return payload;
}

function pushOverflow(
  overflows: MangoTextOverflow[],
  page: MangoTextOverflow["page"],
  field: string,
  text: string | null | undefined,
  limit: number,
) {
  const value = text?.replace(/\s+/g, " ").trim() ?? "";
  if (!value) return;
  if (value.includes("...")) {
    overflows.push({ page, field, length: value.length, limit, text: value });
    return;
  }
  if (value.length > limit) {
    overflows.push({ page, field, length: value.length, limit, text: value });
  }
}

function checkAsset(
  overflows: MangoTextOverflow[],
  asset: MangoSlotAsset | null,
  label: string,
) {
  if (!asset) return;
  pushOverflow(overflows, "slot", `${label}.caption`, asset.caption, MANGO_TEXT_LIMITS.caption);
  pushOverflow(overflows, "slot", `${label}.alt`, asset.alt, MANGO_TEXT_LIMITS.caption);
  pushOverflow(
    overflows,
    "slot",
    `${label}.attribution`,
    asset.attribution,
    MANGO_TEXT_LIMITS.credit,
  );
}

export function checkMangoTextLengths(pilot: MangoPilotExport): MangoLengthCheck {
  const overflows: MangoTextOverflow[] = [];
  for (const page of pilot.pages) {
    pushOverflow(overflows, page.role, "title", page.title, MANGO_TEXT_LIMITS.title);
    for (const [field, value] of Object.entries(page.text)) {
      const key = FIELD_LIMITS[field];
      const limit = key ? MANGO_TEXT_LIMITS[key] : MANGO_TEXT_LIMITS.overview;
      pushOverflow(overflows, page.role, field, value, limit);
    }
  }
  checkAsset(overflows, pilot.slots.hero_fruit, "hero_fruit");
  checkAsset(overflows, pilot.slots.cross_section, "cross_section");
  checkAsset(overflows, pilot.slots.seed, "seed");
  checkAsset(overflows, pilot.slots.culinary_raw, "culinary_raw");
  checkAsset(overflows, pilot.slots.culinary_prep, "culinary_prep");
  checkAsset(overflows, pilot.slots.culinary_dish, "culinary_dish");
  checkAsset(overflows, pilot.slots.origin_map.asset, "origin_map");
  for (const thumb of pilot.slots.cultivar_thumbs) {
    pushOverflow(
      overflows,
      "cultivar_board",
      `${thumb.id}.name`,
      thumb.name,
      MANGO_TEXT_LIMITS.cultivarName,
    );
    checkAsset(overflows, thumb.image, thumb.id);
  }
  return { ok: overflows.length === 0, overflows };
}

function plannedTargets(outDir: string, pages: MangoPilotExport["pages"]) {
  return [
    { kind: "html" as const, path: resolve(outDir, "mango-preview.html") },
    { kind: "pdf" as const, path: resolve(outDir, "mango.pdf") },
    ...pages.map((page) => ({
      kind: "webp" as const,
      path: resolve(outDir, `${page.role}.webp`),
    })),
  ];
}

function escapeHtml(value: string | null | undefined): string {
  return (value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function publicAssetFile(publicPath: string): string {
  return resolve(process.cwd(), "public", publicPath.replace(/^\//, ""));
}

function localAssetReady(asset: MangoSlotAsset | null | undefined): boolean {
  if (!asset?.path?.startsWith(`${MANGO_BOOK_ASSETS}/`)) return false;
  return existsSync(publicAssetFile(asset.path));
}

function previewSrc(publicPath: string): string {
  return `../../../public${publicPath}`;
}

function resolvedSrc(asset: MangoSlotAsset | null | undefined): string | null {
  if (!asset) return null;
  if (localAssetReady(asset)) return previewSrc(asset.path);
  if (asset.url && /^https?:\/\//i.test(asset.url)) return asset.url;
  return null;
}

function assetMarkup(asset: MangoSlotAsset, label: string): string {
  const src = resolvedSrc(asset);
  if (!src) {
    return `<figure class="slot pending"><div class="pending-box" aria-hidden="true"></div><figcaption>${escapeHtml(label)}</figcaption></figure>`;
  }
  return `<figure class="slot">
      <img src="${escapeHtml(src)}" alt="${escapeHtml(asset.alt ?? label)}" />
      <figcaption>${escapeHtml(asset.caption ?? label)}</figcaption>
    </figure>`;
}

function worldMapPlaceholder(): string {
  return `<figure class="map-frame" aria-label="Weltkarte folgt">
      <svg viewBox="0 0 320 150" role="img" aria-hidden="true">
        <rect x="1" y="1" width="318" height="148" fill="#f4f7f5" stroke="rgba(28,34,32,0.18)" />
        <path fill="#d5ddd8" d="M38 58c8-16 24-22 38-16 8-10 24-12 34-4 10-8 26-6 34 4 8-10 24-8 30 2 12-6 26 2 28 14 10 2 16 12 12 22-8 10-22 12-34 8-8 8-22 10-32 4-12 8-28 6-36-2-14 6-30 2-36-10-12 2-22-8-22-18-2-6 0-12 4-16z"/>
        <path fill="#d5ddd8" d="M214 46c10-8 24-8 32 0 8-4 18 0 20 8 8 0 14 8 12 16-6 8-18 10-26 6-8 8-22 8-28 0-10 2-18-6-16-14 0-6 2-12 6-16z"/>
        <path fill="#d5ddd8" d="M78 96c8-4 18-2 22 6 6-2 12 4 10 10-6 6-16 6-22 2-8 2-14-4-14-10 0-4 2-6 4-8z"/>
        <path fill="#d5ddd8" d="M168 102c10-4 22 0 24 8 2 8-6 14-16 14-10 2-18-4-18-12 2-6 6-8 10-10z"/>
        <path fill="#d5ddd8" d="M248 108c8-2 16 2 16 8 0 8-8 12-16 10-8 0-12-6-10-12 2-4 6-6 10-6z"/>
      </svg>
      <figcaption>Weltkarte</figcaption>
    </figure>`;
}

function textBlock(label: string, value: string | null | undefined): string {
  if (!value) return "";
  return `<p class="copy"><span>${escapeHtml(label)}</span>${escapeHtml(value)}</p>`;
}

function renderPage(pilot: MangoPilotExport, page: MangoPilotPage, index: number): string {
  const pageNo = String(index + 1).padStart(2, "0");
  let body = "";
  if (page.role === "hero") {
    body = `
      ${assetMarkup(pilot.slots.hero_fruit, "Frucht")}
      <h1>${escapeHtml(page.text.latin ?? page.title)}</h1>
      ${textBlock("Aroma", page.text.hook)}
      ${textBlock("Überblick", page.text.overview)}
      ${textBlock("Herkunft", page.text.origin)}
      ${textBlock("Küche", page.text.culinary)}
      ${textBlock("Klima", page.text.usda)}
      <p class="meta">${escapeHtml(page.text.growth)} · ${escapeHtml(page.text.use)}</p>`;
  } else if (page.role === "field_notes") {
    body = `
      <h1>${escapeHtml(page.title)}</h1>
      <div class="triptych">
        ${assetMarkup(pilot.slots.hero_fruit, "Frucht")}
        ${assetMarkup(pilot.slots.cross_section, "Anschnitt")}
        ${assetMarkup(pilot.slots.seed, "Samen")}
      </div>
      <div class="notes">
        ${textBlock("Geschmack", page.text.taste)}
        ${textBlock("Anschnitt", page.text.cutNote)}
        ${textBlock("Samen", page.text.seedNote)}
      </div>`;
  } else if (page.role === "kitchen") {
    body = `
      <h1>${escapeHtml(page.title)}</h1>
      <div class="triptych">
        ${assetMarkup(pilot.slots.culinary_raw, "Roh")}
        ${assetMarkup(pilot.slots.culinary_prep, "Zubereitung")}
        ${assetMarkup(pilot.slots.culinary_dish, "Gericht")}
      </div>
      <div class="notes">
        ${textBlock("Roh", page.text.raw)}
        ${textBlock("Saft", page.text.juice)}
        ${textBlock("Vorrat", page.text.preserve)}
        ${textBlock("Zubereitung", page.text.prep)}
        ${textBlock("Passt zu", page.text.pairings)}
        ${textBlock("Hinweis", page.text.warning)}
      </div>`;
  } else if (page.role === "origin") {
    const native = pilot.slots.origin_map.native.slice(0, 6).join(", ");
    body = `
      <h1>${escapeHtml(page.title)}</h1>
      ${
        resolvedSrc(pilot.slots.origin_map.asset)
          ? `<figure class="map-frame"><img src="${escapeHtml(resolvedSrc(pilot.slots.origin_map.asset))}" alt="${escapeHtml(pilot.slots.origin_map.asset.alt ?? "Weltkarte")}" /><figcaption>Weltkarte</figcaption></figure>`
          : worldMapPlaceholder()
      }
      <div class="map">
        <p class="map-kicker">Heimisch</p>
        <p>${escapeHtml(native || page.text.origin)}</p>
        <p class="map-kicker">Angebaut</p>
        <p>${escapeHtml(`${pilot.slots.origin_map.cultivated.length} Regionen`)}</p>
      </div>
      ${textBlock("Garten", page.text.garden)}
      ${textBlock("Klima", page.text.usda)}`;
  } else {
    const tiles = pilot.slots.cultivar_thumbs.slice(0, 6).map((thumb) => {
      const src = resolvedSrc(thumb.image);
      if (!src) {
        return `<figure class="tile pending"><div class="pending-box" aria-hidden="true"></div><figcaption>${escapeHtml(thumb.name)}</figcaption></figure>`;
      }
      return `<figure class="tile">
          <img src="${escapeHtml(src)}" alt="${escapeHtml(thumb.image?.alt ?? thumb.name)}" />
          <figcaption>${escapeHtml(thumb.name)}</figcaption>
        </figure>`;
    });
    body = `
      <h1>${escapeHtml(page.title)}</h1>
      <p class="meta">${escapeHtml(page.text.latin)}</p>
      <div class="board">${tiles.join("")}</div>`;
  }

  return `<article class="sheet" data-role="${page.role}">
    <header class="rule"><span>Fruitimap Field Guide</span><span>${pageNo}</span></header>
    <div class="body">${body}</div>
    <footer class="rule"><span>${escapeHtml(pilot.species.commonName)}</span><span>${escapeHtml(page.title)}</span></footer>
  </article>`;
}

export function renderMangoPreviewHtml(pilot: MangoPilotExport): string {
  const pages = pilot.pages.map((page, index) => renderPage(pilot, page, index)).join("\n");
  return `<!DOCTYPE html>
<html lang="de">
<head>
  <meta charset="utf-8" />
  <title>Mango Pilot · 3:4 Vorschau</title>
  <style>
    :root { color-scheme: light; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 24px;
      background: #efeae2;
      color: #1c2220;
      font-family: "Plus Jakarta Sans", "Segoe UI", sans-serif;
    }
    .deck { display: flex; flex-direction: column; align-items: center; gap: 24px; }
    .sheet {
      width: 420px;
      aspect-ratio: 3 / 4;
      overflow: hidden;
      display: flex;
      flex-direction: column;
      padding: 14px 16px 12px;
      background: #fff;
      box-shadow: 0 10px 28px rgba(28, 34, 32, 0.08);
    }
    .rule {
      display: flex;
      justify-content: space-between;
      gap: 8px;
      color: #5b6560;
      font-size: 10px;
      font-weight: 700;
      letter-spacing: 0.12em;
      text-transform: uppercase;
    }
    header.rule { padding-bottom: 6px; border-bottom: 1px solid #c85a32; }
    footer.rule { margin-top: auto; padding-top: 6px; border-top: 1px solid rgba(28, 34, 32, 0.16); }
    .body { min-height: 0; flex: 1; display: flex; flex-direction: column; gap: 8px; overflow: hidden; }
    h1 { margin: 2px 0 0; font-size: 22px; line-height: 1.15; }
    .copy { clear: both; margin: 0; padding-top: 2px; font-size: 10px; line-height: 1.32; }
    .copy span { display: block; margin-bottom: 2px; color: #5b6560; font-size: 9px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; }
    .meta { margin: 0; color: #5b6560; font-size: 10px; line-height: 1.3; }
    .slot, .tile, .map-frame { margin: 0; min-width: 0; clear: both; }
    .slot, .tile { display: grid; grid-template-rows: auto auto; gap: 4px; }
    .slot img, .tile img { display: block; width: 100%; object-fit: cover; background: #efeae2; }
    .sheet[data-role="hero"] .slot img { height: 132px; }
    .slot img { height: 108px; }
    .triptych { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; clear: both; }
    .triptych .slot img, .triptych .pending-box { height: 68px; }
    .sheet[data-role="field_notes"] .body,
    .sheet[data-role="kitchen"] .body { display: grid; grid-template-rows: auto auto 1fr; align-content: start; gap: 8px; }
    .sheet[data-role="field_notes"] .notes,
    .sheet[data-role="kitchen"] .notes { display: grid; gap: 6px; clear: both; }
    .triptych figcaption, .slot figcaption, .tile figcaption, .map-frame figcaption {
      margin: 0;
      color: #5b6560;
      font-size: 8px;
      line-height: 1.25;
    }
    .map-frame { display: grid; gap: 4px; }
    .map-frame svg, .map-frame img { display: block; width: 100%; height: 118px; object-fit: contain; background: #f4f7f5; }
    .map {
      padding: 8px 10px;
      background: #f6f3ee;
      border: 1px solid rgba(28, 34, 32, 0.12);
      font-size: 11px;
      line-height: 1.35;
    }
    .map p { margin: 0 0 4px; }
    .map-kicker { color: #5b6560; font-size: 9px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; }
    .board { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; min-height: 0; }
    .tile img, .tile .pending-box { height: 88px; }
    .pending-box {
      height: 100%;
      min-height: 68px;
      border: 1px solid rgba(28, 34, 32, 0.18);
      background: #f6f3ee;
    }
  </style>
</head>
<body>
  <div class="deck">
    ${pages}
  </div>
</body>
</html>
`;
}

export async function renderMangoPdf(
  pilot: MangoPilotExport,
  outDir = resolve(process.cwd(), MANGO_PILOT_OUT),
): Promise<MangoRenderResult> {
  mkdirSync(outDir, { recursive: true });
  const lengthCheck = checkMangoTextLengths(pilot);
  return {
    ok: lengthCheck.ok,
    status: "scaffold",
    source: MANGO_PILOT_JSON,
    outDir,
    preview: MANGO_PREVIEW_HTML,
    targets: plannedTargets(outDir, pilot.pages).filter((target) => target.kind === "pdf"),
    lengthCheck,
    message: "PDF-Export ist vorbereitet, aber noch nicht gerendert.",
  };
}

export async function renderMangoWebp(
  pilot: MangoPilotExport,
  outDir = resolve(process.cwd(), MANGO_PILOT_OUT),
): Promise<MangoRenderResult> {
  mkdirSync(outDir, { recursive: true });
  const lengthCheck = checkMangoTextLengths(pilot);
  return {
    ok: lengthCheck.ok,
    status: "scaffold",
    source: MANGO_PILOT_JSON,
    outDir,
    preview: MANGO_PREVIEW_HTML,
    targets: plannedTargets(outDir, pilot.pages).filter((target) => target.kind === "webp"),
    lengthCheck,
    message: "WebP-Export ist vorbereitet, aber noch nicht gerendert.",
  };
}

export async function renderMangoPilot(
  jsonPath?: string,
  outDir = resolve(process.cwd(), MANGO_PILOT_OUT),
): Promise<MangoRenderResult> {
  const pilot = loadMangoPilot(jsonPath);
  const lengthCheck = checkMangoTextLengths(pilot);
  mkdirSync(outDir, { recursive: true });
  if (!lengthCheck.ok) {
    const result: MangoRenderResult = {
      ok: false,
      status: "scaffold",
      source: MANGO_PILOT_JSON,
      outDir,
      preview: MANGO_PREVIEW_HTML,
      targets: plannedTargets(outDir, pilot.pages),
      lengthCheck,
      message: `Textlängen-Check fehlgeschlagen: ${lengthCheck.overflows.length} Überschreitungen.`,
    };
    writeFileSync(
      resolve(outDir, "manifest.json"),
      `${JSON.stringify({ ...result, pages: pilot.pages.map((page) => page.role) }, null, 2)}\n`,
      "utf8",
    );
    return result;
  }

  const previewPath = resolve(outDir, "mango-preview.html");
  writeFileSync(previewPath, renderMangoPreviewHtml(pilot), "utf8");
  const pdf = await renderMangoPdf(pilot, outDir);
  const webp = await renderMangoWebp(pilot, outDir);
  const result: MangoRenderResult = {
    ok: true,
    status: "ready",
    source: MANGO_PILOT_JSON,
    outDir,
    preview: MANGO_PREVIEW_HTML,
    targets: [
      { kind: "html", path: previewPath },
      ...pdf.targets,
      ...webp.targets,
    ],
    lengthCheck,
    message: "3:4-Vorschau geschrieben; PDF- und WebP-Renderer folgen.",
  };
  writeFileSync(
    resolve(outDir, "manifest.json"),
    `${JSON.stringify(
      {
        ...result,
        pages: pilot.pages.map((page) => page.role),
        mediaStatus: {
          pendingAssets: [
            pilot.slots.hero_fruit,
            pilot.slots.cross_section,
            pilot.slots.seed,
            pilot.slots.culinary_raw,
            pilot.slots.culinary_prep,
            pilot.slots.culinary_dish,
            pilot.slots.origin_map.asset,
            ...pilot.slots.cultivar_thumbs.flatMap((thumb) => (thumb.image ? [thumb.image] : [])),
          ]
            .filter((asset) => !resolvedSrc(asset))
            .map((asset) => asset.path),
          pendingCultivars: pilot.slots.cultivar_thumbs
            .filter((thumb) => thumb.status === MANGO_PENDING_ASSET)
            .map((thumb) => thumb.id),
        },
      },
      null,
      2,
    )}\n`,
    "utf8",
  );
  return result;
}

async function main() {
  const result = await renderMangoPilot();
  console.log(`${result.message} preview=${result.preview} overflows=${result.lengthCheck.overflows.length}`);
  if (!result.ok) process.exitCode = 1;
}

const invokedDirectly = process.argv[1]?.includes("render-mango-pdf");
if (invokedDirectly) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
