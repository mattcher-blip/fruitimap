/** Seiten-IDs und URLs im Frucht-Buch, inklusive Gattungs-Ausblick. */

import { genusOutlookTitle as localizedGenusOutlookTitle } from "@/lib/book-copy";
import { parseBookLanguage } from "@/lib/book-sort";

export const GENUS_OUTLOOK_PREFIX = "gattung:";
export const BOOK_COVER_ID = "cover";

export function isBookCoverId(id: string | null | undefined): boolean {
  return id === BOOK_COVER_ID;
}

export function activeBookPages(streamIds: string[]): string[] {
  return [BOOK_COVER_ID, ...streamIds];
}

export function bookCoverHref(language?: string | null): string {
  return withBookLanguage("/frucht-buch", language);
}

export function genusOutlookId(genus: string): string {
  return `${GENUS_OUTLOOK_PREFIX}${genus.trim()}`;
}

export function isGenusOutlookId(id: string | null | undefined): boolean {
  return Boolean(id?.startsWith(GENUS_OUTLOOK_PREFIX));
}

export function genusFromOutlookId(id: string): string {
  return id.startsWith(GENUS_OUTLOOK_PREFIX)
    ? id.slice(GENUS_OUTLOOK_PREFIX.length)
    : id;
}

export function withBookLanguage(
  href: string,
  language?: string | null,
): string {
  if (!language) return href;
  const locale = parseBookLanguage(language);
  const hashIndex = href.indexOf("#");
  const hash = hashIndex >= 0 ? href.slice(hashIndex) : "";
  const withoutHash = hashIndex >= 0 ? href.slice(0, hashIndex) : href;
  const queryIndex = withoutHash.indexOf("?");
  const path = queryIndex >= 0 ? withoutHash.slice(0, queryIndex) : withoutHash;
  const params = new URLSearchParams(
    queryIndex >= 0 ? withoutHash.slice(queryIndex + 1) : "",
  );
  params.set("lang", locale);
  const qs = params.toString();
  return `${path}${qs ? `?${qs}` : ""}${hash}`;
}

export function bookPageHref(id: string, language?: string | null): string {
  if (isBookCoverId(id)) return bookCoverHref(language);
  const path = isGenusOutlookId(id)
    ? `/frucht-buch/gattung/${encodeURIComponent(genusFromOutlookId(id))}`
    : `/frucht-buch/${encodeURIComponent(id)}`;
  return withBookLanguage(path, language);
}

export function leafIdFromPath(pathname: string): string | null {
  const parts = pathname.split("/").filter(Boolean);
  if (parts[0] !== "frucht-buch") return null;
  if (parts[1] === "gattung" && parts[2]) {
    return genusOutlookId(decodeURIComponent(parts[2]));
  }
  if (parts[1] && parts.length === 2) return decodeURIComponent(parts[1]);
  if (!parts[1]) return BOOK_COVER_ID;
  return null;
}

export function genusOutlookTitle(genus: string, language?: string | null): string {
  return localizedGenusOutlookTitle(genus, language);
}
