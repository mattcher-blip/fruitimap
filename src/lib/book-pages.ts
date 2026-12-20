/** Seiten-IDs und URLs im Frucht-Buch, inklusive Gattungs-Ausblick. */

export const GENUS_OUTLOOK_PREFIX = "gattung:";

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

export function bookPageHref(id: string): string {
  if (isGenusOutlookId(id)) {
    return `/frucht-buch/gattung/${encodeURIComponent(genusFromOutlookId(id))}`;
  }
  return `/frucht-buch/${encodeURIComponent(id)}`;
}

export function leafIdFromPath(pathname: string): string | null {
  const parts = pathname.split("/").filter(Boolean);
  if (parts[0] !== "frucht-buch") return null;
  if (parts[1] === "gattung" && parts[2]) {
    return genusOutlookId(decodeURIComponent(parts[2]));
  }
  if (parts[1] && parts.length === 2) return decodeURIComponent(parts[1]);
  return null;
}

export function genusOutlookTitle(genus: string): string {
  return `Weitere Arten der Gattung ${genus} – folgen später`;
}
