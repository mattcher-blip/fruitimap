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

const WEAK_PHOTO_RE =
  /\b(insect|insects|caterpillar|larva|larvae|leaf|leaves|foliage|blatt|blätter|raupe|larve|insekt)\b/i;

const FRUIT_AUDIT = new Set(["fruit_close_up", "fruit_on_tree", "cut_fruit"]);
const WEAK_AUDIT = new Set([
  "foliage_branch",
  "flower",
  "bark_trunk",
  "herbarium_sheet",
  "habitat_landscape",
  "other",
]);

export function fruitPhotoText(item: SpeciesMedia): string {
  return [item.caption, item.alt_text, item.url, item.source_name, item.source]
    .filter(Boolean)
    .join(" ");
}

export function fruitPhotoRank(item: SpeciesMedia): number {
  const category = item.audit_category?.trim() ?? "";
  if (FRUIT_AUDIT.has(category) && (item.fruit_score == null || item.fruit_score >= 60)) {
    return 4;
  }
  if (WEAK_AUDIT.has(category) || WEAK_PHOTO_RE.test(fruitPhotoText(item))) {
    return 0;
  }
  if (item.fruit_score != null && item.fruit_score < 60) return 0;
  if (item.media_type === "fruit") return 3;
  if (item.media_type === "illustration") return 2;
  return 1;
}

export function isLikelyFruitPhoto(item: SpeciesMedia | null | undefined): boolean {
  if (!item) return false;
  const category = item.audit_category?.trim() ?? "";
  return FRUIT_AUDIT.has(category) && (item.fruit_score == null || item.fruit_score >= 60);
}

export function pickFruitPlate(media: SpeciesMedia[]): SpeciesMedia | null {
  const usable = media.filter(
    (item) => isPhotoMediaType(item.media_type) && isUsableImageUrl(item.url),
  );
  if (usable.length === 0) return null;
  return [...usable].sort((a, b) => {
    const fruit = fruitPhotoRank(b) - fruitPhotoRank(a);
    if (fruit !== 0) return fruit;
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
