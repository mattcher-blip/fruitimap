/**
 * Grundgerüst für PDF- und WebP-Export aus dem Mango-Pilotdatensatz.
 * Liest dieselbe Quelle wie die App-Seiten: build/book-pilot/mango.json
 *
 *   npx tsx scripts/export-mango-pilot.ts
 *   npx tsx scripts/render-mango-pdf.ts
 *
 * Schreibt vorerst nur build/book-pilot/out/manifest.json.
 * Die eigentliche PDF- und WebP-Erzeugung folgt über renderMangoPdf / renderMangoWebp.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  MANGO_PILOT_JSON,
  MANGO_PILOT_OUT,
  MANGO_PILOT_SCHEMA,
  type MangoPilotExport,
  type MangoRenderResult,
} from "./mango-pilot-schema";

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

function plannedTargets(outDir: string, pages: MangoPilotExport["pages"]) {
  return [
    { kind: "pdf" as const, path: resolve(outDir, "mango.pdf") },
    ...pages.map((page) => ({
      kind: "webp" as const,
      path: resolve(outDir, `${page.role}.webp`),
    })),
  ];
}

export async function renderMangoPdf(
  pilot: MangoPilotExport,
  outDir = resolve(process.cwd(), MANGO_PILOT_OUT),
): Promise<MangoRenderResult> {
  mkdirSync(outDir, { recursive: true });
  return {
    ok: true,
    status: "scaffold",
    source: MANGO_PILOT_JSON,
    outDir,
    targets: plannedTargets(outDir, pilot.pages).filter((target) => target.kind === "pdf"),
    message: "PDF-Export ist vorbereitet, aber noch nicht gerendert.",
  };
}

export async function renderMangoWebp(
  pilot: MangoPilotExport,
  outDir = resolve(process.cwd(), MANGO_PILOT_OUT),
): Promise<MangoRenderResult> {
  mkdirSync(outDir, { recursive: true });
  return {
    ok: true,
    status: "scaffold",
    source: MANGO_PILOT_JSON,
    outDir,
    targets: plannedTargets(outDir, pilot.pages).filter((target) => target.kind === "webp"),
    message: "WebP-Export ist vorbereitet, aber noch nicht gerendert.",
  };
}

export async function renderMangoPilot(
  jsonPath?: string,
  outDir = resolve(process.cwd(), MANGO_PILOT_OUT),
): Promise<MangoRenderResult> {
  const pilot = loadMangoPilot(jsonPath);
  const pdf = await renderMangoPdf(pilot, outDir);
  const webp = await renderMangoWebp(pilot, outDir);
  const result: MangoRenderResult = {
    ok: pdf.ok && webp.ok,
    status: "scaffold",
    source: MANGO_PILOT_JSON,
    outDir,
    targets: [...pdf.targets, ...webp.targets],
    message: "PDF- und WebP-Schnittstelle bereit; Renderer folgt.",
  };
  writeFileSync(
    resolve(outDir, "manifest.json"),
    `${JSON.stringify({ ...result, pages: pilot.pages.map((page) => page.role) }, null, 2)}\n`,
    "utf8",
  );
  return result;
}

async function main() {
  const result = await renderMangoPilot();
  console.log(`${result.message} targets=${result.targets.length}`);
}

const invokedDirectly = process.argv[1]?.includes("render-mango-pdf");
if (invokedDirectly) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
