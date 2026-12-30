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

function foldCreditToken(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "");
}

export function fruitPlateCredit(item: SpeciesMedia): string {
  const attribution = item.attribution?.trim() ?? "";
  const license = item.license?.trim() ?? "";
  if (!attribution) return license;
  if (!license) return attribution;
  const attributionFold = foldCreditToken(attribution);
  const licenseFold = foldCreditToken(license);
  if (
    attributionFold.includes(licenseFold) ||
    (/ccby/.test(attributionFold) && /ccby/.test(licenseFold))
  ) {
    return attribution;
  }
  return `${attribution} · ${license}`;
}

export type FruitMediaSize = "thumb" | "medium" | "full";

const INAT_SIZE_RE =
  /\/(square|small|medium|large|original)\.(jpe?g|png|gif|webp)(\?.*)?$/i;

function wikimediaThumbUrl(url: string, width: number): string | null {
  try {
    const parsed = new URL(url);
    if (!parsed.hostname.endsWith("wikimedia.org")) return null;
    if (parsed.pathname.includes("/thumb/")) return url;
    const match = parsed.pathname.match(
      /^(\/wikipedia\/[^/]+)\/([0-9a-f])\/([0-9a-f]{2})\/([^/]+)$/i,
    );
    if (!match) return null;
    parsed.pathname = `${match[1]}/thumb/${match[2]}/${match[3]}/${match[4]}/${width}px-${match[4]}`;
    return parsed.toString();
  } catch {
    return null;
  }
}

/** Kleinere Übersichtsbilder; das Original bleibt für die Detailansicht. */
export function fruitMediaDisplayUrl(
  url: string | null | undefined,
  size: FruitMediaSize = "full",
): string | null {
  const trimmed = url?.trim() ?? "";
  if (!trimmed) return null;
  if (size === "full") return trimmed;

  if (INAT_SIZE_RE.test(trimmed)) {
    const token = size === "thumb" ? "small" : "medium";
    return trimmed.replace(INAT_SIZE_RE, `/${token}.$2$3`);
  }

  const wikiWidth = size === "thumb" ? 320 : 640;
  return wikimediaThumbUrl(trimmed, wikiWidth) ?? trimmed;
}
