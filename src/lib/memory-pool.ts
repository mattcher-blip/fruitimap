import type { SpeciesListItem } from "@/lib/catalog/types";

export const MEMORY_CARD_COUNTS = [12, 24, 36, 48] as const;
export type MemoryCardCount = (typeof MEMORY_CARD_COUNTS)[number];
export type MemoryPoolId = "highlights" | "bookmark" | "wishlist";

export type MemoryCardItem = {
  id: string;
  scientificName: string;
  vernacularName?: string | null;
  photoUrl: string;
  credit: string;
};

export function isFreeMemoryCount(count: MemoryCardCount): boolean {
  return count === 12;
}

export function isFreeMemoryPool(pool: MemoryPoolId): boolean {
  return pool === "highlights";
}

export function toMemoryItems(items: SpeciesListItem[]): MemoryCardItem[] {
  return items
    .filter(
      (item) =>
        item.hasPhoto &&
        item.photoUrl &&
        (item.photoAttribution || item.photoLicense),
    )
    .map((item) => ({
      id: item.id,
      scientificName: item.scientificName,
      vernacularName: item.vernacularName,
      photoUrl: item.photoFullUrl || item.photoUrl || "",
      credit: [item.photoAttribution, item.photoLicense].filter(Boolean).join(" · "),
    }));
}

export function pickMemoryRound(pool: MemoryCardItem[], cardCount: number): MemoryCardItem[] {
  const pairs = Math.max(1, Math.floor(cardCount / 2));
  const copy = [...pool];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, Math.min(pairs, copy.length));
}
