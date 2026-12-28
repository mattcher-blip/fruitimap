/** Gattungs-Vollständigkeit gegenüber Kew/POWO für Buch-Ausblickseiten. */

import genusCoverageCatalog from "@/lib/data/genus-coverage.json";
import type { BookSortMode } from "@/lib/book-sort";
import {
  genusOutlookId,
  genusOutlookTitle,
} from "@/lib/book-pages";

export type GenusCoverageRecord = {
  genus: string;
  accepted_count_kew: number;
  missing_species: string[];
  note: string;
};

export type GenusOutlookPayload = {
  genus: string;
  family: string | null;
  presentCount: number;
  acceptedCountKew: number;
  missingSpecies: string[];
  note: string;
  title: string;
};

type GenusCoverageCatalog = {
  source: string;
  updatedAt: string;
  genera: GenusCoverageRecord[];
};

const catalog = genusCoverageCatalog as GenusCoverageCatalog;

const byGenus = new Map(
  catalog.genera.map((entry) => [entry.genus.toLowerCase(), entry]),
);

export function listGenusCoverage(): GenusCoverageRecord[] {
  return catalog.genera;
}

export function getGenusCoverage(genus: string): GenusCoverageRecord | null {
  return byGenus.get(genus.trim().toLowerCase()) ?? null;
}

export function binomialOf(scientificName: string): string {
  const parts = scientificName.trim().split(/\s+/);
  if (parts.length < 2) return scientificName.trim();
  return `${parts[0]} ${parts[1]}`;
}

export function genusOfScientificName(scientificName: string): string {
  return scientificName.trim().split(/\s+/)[0] ?? "";
}

export function bookSortShowsGenusOutlook(sort: BookSortMode): boolean {
  return sort === "family" || sort === "scientific";
}

export function genusNeedsOutlook(
  genus: string,
  presentCount: number,
): boolean {
  const coverage = getGenusCoverage(genus);
  if (!coverage) return false;
  return presentCount > 0 && presentCount < coverage.accepted_count_kew;
}

export function insertGenusOutlookIds(
  sortedIds: string[],
  genusById: Map<string, string>,
): string[] {
  if (sortedIds.length === 0) return sortedIds;
  const presentByGenus = new Map<string, number>();
  for (const id of sortedIds) {
    const genus = genusById.get(id)?.trim();
    if (!genus) continue;
    presentByGenus.set(genus, (presentByGenus.get(genus) ?? 0) + 1);
  }

  const expanded: string[] = [];
  for (let i = 0; i < sortedIds.length; i += 1) {
    const id = sortedIds[i];
    expanded.push(id);
    const genus = genusById.get(id)?.trim() ?? "";
    const nextGenus =
      i + 1 < sortedIds.length ? (genusById.get(sortedIds[i + 1])?.trim() ?? "") : "";
    if (!genus || genus === nextGenus) continue;
    if (genusNeedsOutlook(genus, presentByGenus.get(genus) ?? 0)) {
      expanded.push(genusOutlookId(genus));
    }
  }
  return expanded;
}

export function buildGenusOutlook(params: {
  genus: string;
  presentNames: string[];
  family?: string | null;
  language?: string | null;
}): GenusOutlookPayload | null {
  const coverage = getGenusCoverage(params.genus);
  if (!coverage) return null;
  const present = new Set(
    params.presentNames.map((name) => binomialOf(name).toLowerCase()),
  );
  const missingSpecies = coverage.missing_species.filter(
    (name) => !present.has(binomialOf(name).toLowerCase()),
  );
  return {
    genus: coverage.genus,
    family: params.family ?? null,
    presentCount: present.size,
    acceptedCountKew: coverage.accepted_count_kew,
    missingSpecies,
    note: coverage.note,
    title: genusOutlookTitle(coverage.genus, params.language),
  };
}
