import { getSteckbriefById, listSteckbriefe, type SpeciesSteckbrief } from "@/lib/species";

export type PairingReason = "taste" | "use" | "family" | "related";

export type FruitPairing = {
  id: string;
  a: SpeciesSteckbrief;
  b: SpeciesSteckbrief;
  score: number;
  reasons: PairingReason[];
  blurb: string;
  pro?: boolean;
};

const REASON_LABELS: Record<PairingReason, string> = {
  taste: "Geschmack",
  use: "Verwendung",
  family: "Familie",
  related: "Verwandte",
};

export function pairingReasonLabel(reason: PairingReason): string {
  return REASON_LABELS[reason];
}

function overlap<T>(a: T[], b: T[]): T[] {
  const setB = new Set(b);
  return a.filter((x) => setB.has(x));
}

export function scorePair(a: SpeciesSteckbrief, b: SpeciesSteckbrief): FruitPairing | null {
  if (a.species.id === b.species.id) return null;

  const tasteHits = overlap(a.profile.tastes, b.profile.tastes);
  const useHits = overlap(a.profile.uses, b.profile.uses);
  const sameFamily = a.family.id === b.family.id;
  const related =
    a.profile.related_species_ids.includes(b.species.id) ||
    b.profile.related_species_ids.includes(a.species.id);

  const reasons: PairingReason[] = [];
  let score = 0;
  if (tasteHits.length) {
    reasons.push("taste");
    score += tasteHits.length * 2;
  }
  if (useHits.length) {
    reasons.push("use");
    score += useHits.length * 2;
  }
  if (sameFamily) {
    reasons.push("family");
    score += 3;
  }
  if (related) {
    reasons.push("related");
    score += 4;
  }

  if (score === 0) return null;

  const bits: string[] = [];
  if (tasteHits.length) {
    bits.push(`gemeinsamer Geschmack (${tasteHits.join(", ")})`);
  }
  if (useHits.length) {
    bits.push(`ähnliche Verwendung (${useHits.join(", ")})`);
  }
  if (sameFamily) bits.push(`gleiche Familie ${a.family.scientific_name}`);
  if (related) bits.push("explizit als Verwandte verknüpft");

  return {
    id: `${a.species.id}__${b.species.id}`,
    a,
    b,
    score,
    reasons,
    blurb: bits.join(" · "),
  };
}

export function buildPairings(focusSpeciesId?: string | null): FruitPairing[] {
  const all = listSteckbriefe();
  const pairs: FruitPairing[] = [];
  const seen = new Set<string>();

  for (let i = 0; i < all.length; i += 1) {
    for (let j = i + 1; j < all.length; j += 1) {
      const pair = scorePair(all[i], all[j]);
      if (!pair) continue;
      const key = [pair.a.species.id, pair.b.species.id].sort().join(":");
      if (seen.has(key)) continue;
      seen.add(key);
      pairs.push(pair);
    }
  }

  let result = pairs.sort((x, y) => y.score - x.score);

  if (focusSpeciesId) {
    result = result.filter(
      (p) => p.a.species.id === focusSpeciesId || p.b.species.id === focusSpeciesId,
    );
  }

  // Höchstes Pairing als Pro markieren (erweiterte Analyse)
  if (result.length > 0) {
    result = result.map((p, idx) => (idx === 0 ? { ...p, pro: true } : p));
  }

  return result;
}

export function getSpeciesOptions() {
  return listSteckbriefe().map((s) => ({
    id: s.species.id,
    label:
      s.vernacular_names.find((n) => n.is_preferred)?.name ??
      s.species.scientific_name,
    scientific_name: s.species.scientific_name,
  }));
}

export function resolvePair(
  idA: string | null,
  idB: string | null,
): FruitPairing | null {
  if (!idA || !idB) return null;
  const a = getSteckbriefById(idA);
  const b = getSteckbriefById(idB);
  if (!a || !b) return null;
  return scorePair(a, b);
}
