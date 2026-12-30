/**
 * Liest vorhandene Profil-Übersetzungen.
 * Deutsch bleibt Master; fehlende oder veraltete Zeilen fallen auf Deutsch zurück.
 * Schreibt nichts und ändert keine Tabellen.
 */

import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { parseBookLanguage } from "@/lib/book-sort";

const HASH_VERSION = "v1";
const SOURCE_FIELDS = [
  "best_use",
  "prep_tip",
  "flavor_notes",
  "pairings_notes",
  "pollination_notes",
  "care_notes",
] as const;

const TRANSLATION_LOCALES = new Set(["en", "es", "pt", "fr", "it", "ja"]);

type SourceField = (typeof SOURCE_FIELDS)[number];
type SourceTexts = Record<SourceField, string>;

export type ProfileTranslationRow = {
  best_use: string | null;
  prep_tip: string | null;
  flavor_notes: string | null;
  pairings_notes: string | null;
  pollination_notes: string | null;
  care_notes: string | null;
  fruit_summary?: string | null;
  usage_and_warnings?: string | null;
  harvest_path?: string | null;
  care_and_habitat?: string | null;
  accordion_meta?: unknown;
  source_hash: string | null;
};

export type ProfileTranslationTexts = SourceTexts & {
  fruit_summary: string | null;
  usage_and_warnings: string | null;
  harvest_path: string | null;
  care_and_habitat: string | null;
  accordion_meta: unknown;
};

function hasText(value: string | null | undefined): value is string {
  return Boolean(value && value.trim());
}

function sourceTexts(row: Partial<SourceTexts> | null | undefined): SourceTexts | null {
  if (!row) return null;
  const draft = {} as SourceTexts;
  for (const field of SOURCE_FIELDS) {
    const value = row[field];
    if (!hasText(value)) return null;
    draft[field] = value.trim();
  }
  return draft;
}

function sourceHash(source: SourceTexts): string {
  const payload = [HASH_VERSION, ...SOURCE_FIELDS.map((field) => source[field])].join(
    "\u001f",
  );
  return createHash("sha256").update(payload, "utf8").digest("hex");
}

function translationComplete(row: ProfileTranslationRow | null): row is ProfileTranslationRow {
  if (!row) return false;
  return SOURCE_FIELDS.every((field) => hasText(row[field]));
}

export async function loadCurrentProfileTranslation(
  client: SupabaseClient,
  speciesId: string,
  locale: string,
  german: Partial<SourceTexts> | null | undefined,
): Promise<ProfileTranslationTexts | null> {
  const language = parseBookLanguage(locale);
  if (language === "de" || !TRANSLATION_LOCALES.has(language)) return null;
  const source = sourceTexts(german);
  if (!source) return null;

  const dkSelect =
    "best_use, prep_tip, flavor_notes, pairings_notes, pollination_notes, care_notes, fruit_summary, usage_and_warnings, harvest_path, care_and_habitat, accordion_meta, source_hash";
  const baseSelect =
    "best_use, prep_tip, flavor_notes, pairings_notes, pollination_notes, care_notes, source_hash";

  let data: ProfileTranslationRow | null = null;
  let error: { message: string } | null = null;
  const primary = await client
    .from("species_profile_translations")
    .select(dkSelect)
    .eq("species_id", speciesId)
    .eq("locale", language)
    .maybeSingle();
  data = (primary.data as ProfileTranslationRow | null) ?? null;
  error = primary.error;
  if (error) {
    const fallback = await client
      .from("species_profile_translations")
      .select(baseSelect)
      .eq("species_id", speciesId)
      .eq("locale", language)
      .maybeSingle();
    data = (fallback.data as ProfileTranslationRow | null) ?? null;
    error = fallback.error;
  }

  if (error || !translationComplete(data as ProfileTranslationRow | null)) {
    return null;
  }
  const row = data as ProfileTranslationRow;
  if (!row.source_hash || row.source_hash !== sourceHash(source)) {
    return null;
  }
  return {
    best_use: row.best_use!.trim(),
    prep_tip: row.prep_tip!.trim(),
    flavor_notes: row.flavor_notes!.trim(),
    pairings_notes: row.pairings_notes!.trim(),
    pollination_notes: row.pollination_notes!.trim(),
    care_notes: row.care_notes!.trim(),
    fruit_summary: hasText(row.fruit_summary) ? row.fruit_summary.trim() : null,
    usage_and_warnings: hasText(row.usage_and_warnings)
      ? row.usage_and_warnings.trim()
      : null,
    harvest_path: hasText(row.harvest_path) ? row.harvest_path.trim() : null,
    care_and_habitat: hasText(row.care_and_habitat)
      ? row.care_and_habitat.trim()
      : null,
    accordion_meta: row.accordion_meta ?? null,
  };
}
