/**
 * Prüft Texte auf Hiragana, Katakana, CJK und Hangul in Nicht-CJK-Sprachen.
 *
 *   npx tsx scripts/check-script-leaks.ts
 *   npx tsx scripts/check-script-leaks.ts --block
 *
 * Liest das lokale Fixture und, falls Env gesetzt ist, deutsche Master-Texte
 * sowie Übersetzungen aus Supabase. Ohne Env bleibt der Lauf beim Fixture.
 */

import { createClient } from "@supabase/supabase-js";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  detectScriptLeaks,
  reportScriptLeaks,
  sanitizeScriptText,
  type ScriptLeak,
} from "../src/lib/script-guard";

const FIXTURE_PATH = "scripts/fixtures/script-leak-fixes.json";
const PROFILE_FIELDS = [
  "flavor_notes",
  "best_use",
  "prep_tip",
  "pairings_notes",
  "pollination_notes",
  "care_notes",
] as const;

type FixtureFile = {
  species: {
    id: string;
    scientificName: string;
    leak: string;
    replacement: string;
    fields: string[];
  }[];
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

function readFixture(): FixtureFile {
  return JSON.parse(
    readFileSync(resolve(process.cwd(), FIXTURE_PATH), "utf8"),
  ) as FixtureFile;
}

async function scanLive(): Promise<ScriptLeak[]> {
  const url = envValue(["SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_URL"]);
  const key = envValue([
    "SUPABASE_SERVICE_ROLE_KEY",
    "SUPABASE_SECRET_KEY",
    "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
    "NEXT_PUBLIC_SUPABASE_ANON_KEY",
  ]);
  if (!url || !key) return [];

  const sb = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const leaks: ScriptLeak[] = [];

  const profiles = await sb
    .from("species_profiles")
    .select(
      "species_id, flavor_notes, best_use, prep_tip, pairings_notes, pollination_notes, care_notes",
    );
  if (profiles.error) throw profiles.error;
  for (const raw of profiles.data ?? []) {
    const row = raw as unknown as Record<string, string | null>;
    leaks.push(
      ...detectScriptLeaks(
        String(row.species_id ?? ""),
        "de",
        Object.fromEntries(PROFILE_FIELDS.map((field) => [field, row[field] ?? null])),
      ),
    );
  }

  const translations = await sb
    .from("species_profile_translations")
    .select(
      "species_id, locale, flavor_notes, best_use, prep_tip, pairings_notes, pollination_notes, care_notes",
    );
  if (!translations.error) {
    for (const raw of translations.data ?? []) {
      const row = raw as unknown as Record<string, string | null>;
      leaks.push(
        ...detectScriptLeaks(
          String(row.species_id ?? ""),
          String(row.locale ?? "en"),
          Object.fromEntries(PROFILE_FIELDS.map((field) => [field, row[field] ?? null])),
        ),
      );
    }
  }

  const names = await sb.from("vernacular_names").select("species_id, language_code, name");
  if (names.error) throw names.error;
  for (const row of names.data ?? []) {
    leaks.push(
      ...detectScriptLeaks(row.species_id as string, String(row.language_code ?? "de"), {
        vernacular_name: row.name as string,
      }),
    );
  }

  return leaks;
}

async function main() {
  loadEnvFiles();
  const block = process.argv.includes("--block");
  const fixture = readFixture();
  const fixtureLeaks = fixture.species.flatMap((entry) => {
    const cleaned = sanitizeScriptText(entry.leak, "de").text;
    if (cleaned === entry.replacement) return [];
    return detectScriptLeaks(entry.id, "de", { fixture: entry.leak });
  });
  const liveLeaks = await scanLive();
  const leaks = [...fixtureLeaks, ...liveLeaks];
  reportScriptLeaks(liveLeaks, { block: false, label: "script-guard" });
  reportScriptLeaks(fixtureLeaks, { block, label: "script-guard-fixture" });
  if (block && liveLeaks.length) {
    reportScriptLeaks(liveLeaks, { block: true, label: "script-guard" });
  }
  console.log(
    `script-guard · fixture ${fixture.species.length} · live-leaks ${liveLeaks.length}` +
      `${liveLeaks.length || envValue(["SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_URL"]) ? " · live geprüft" : " · nur Fixture"}`,
  );
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
