/** Katalog-Ansichten: Buch, Karte, Galerie, Memory. */

export const CATALOG_VIEWS = ["book", "map", "gallery", "memory"] as const;

export type CatalogView = (typeof CATALOG_VIEWS)[number];

export const DEFAULT_CATALOG_VIEW: CatalogView = "book";

export const CATALOG_VIEW_HREF: Record<CatalogView, string> = {
  book: "/frucht-buch",
  map: "/karte",
  gallery: "/galerie",
  memory: "/memory",
};

export const CATALOG_VIEW_LABEL: Record<CatalogView, string> = {
  book: "Buch",
  map: "Karte",
  gallery: "Galerie",
  memory: "Memory",
};

export function isCatalogView(value: string | null | undefined): value is CatalogView {
  return CATALOG_VIEWS.includes(value as CatalogView);
}

export function catalogViewFromPath(pathname: string): CatalogView | null {
  if (pathname === "/frucht-buch" || pathname.startsWith("/frucht-buch/")) {
    if (
      pathname.startsWith("/frucht-buch/notizblock") ||
      pathname.startsWith("/frucht-buch/wunschliste")
    ) {
      return null;
    }
    return "book";
  }
  if (pathname === "/karte" || pathname.startsWith("/karte/")) return "map";
  if (pathname === "/galerie" || pathname.startsWith("/galerie/")) return "gallery";
  if (pathname === "/memory" || pathname.startsWith("/memory/")) return "memory";
  return null;
}

export function catalogViewHref(
  view: CatalogView,
  speciesId?: string | null,
  language?: string | null,
): string {
  const base = CATALOG_VIEW_HREF[view];
  const params = new URLSearchParams();
  if (view === "book") {
    const path = speciesId
      ? `/frucht-buch/${encodeURIComponent(speciesId)}`
      : "/frucht-buch";
    if (language) params.set("lang", language);
    const qs = params.toString();
    return qs ? `${path}?${qs}` : path;
  }
  if (speciesId) params.set("species", speciesId);
  if (language) params.set("lang", language);
  const qs = params.toString();
  return qs ? `${base}?${qs}` : base;
}

export function isCatalogChromePath(pathname: string): boolean {
  return catalogViewFromPath(pathname) !== null;
}
