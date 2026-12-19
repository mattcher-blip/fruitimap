import type { SpeciesMedia } from "@/lib/species";

export const PHOTO_MEDIA_TYPES = ["fruit", "image", "illustration"] as const;

export function isPhotoMediaType(mediaType: string | null | undefined): boolean {
  return PHOTO_MEDIA_TYPES.includes(
    (mediaType ?? "") as (typeof PHOTO_MEDIA_TYPES)[number],
  );
}

export function isUsableImageUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function coverRank(item: SpeciesMedia): number {
  return item.is_cover || item.is_primary ? 0 : 1;
}

function reviewRank(item: SpeciesMedia): number {
  return item.needs_review === true ? 1 : 0;
}

export function pickFruitPlate(media: SpeciesMedia[]): SpeciesMedia | null {
  const usable = media.filter(
    (item) => isPhotoMediaType(item.media_type) && isUsableImageUrl(item.url),
  );
  if (usable.length === 0) return null;
  return [...usable].sort((a, b) => {
    const review = reviewRank(a) - reviewRank(b);
    if (review !== 0) return review;
    return coverRank(a) - coverRank(b);
  })[0];
}

export function fruitPlateCredit(item: SpeciesMedia): string {
  return [item.attribution, item.license].filter(Boolean).join(" · ");
}
