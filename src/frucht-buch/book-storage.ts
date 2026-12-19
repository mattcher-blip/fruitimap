/** Lokales Lesezeichen und Buch-Stand für das Frucht-Buch. */

import type { FoodScope } from "@/lib/catalog/scope";
import type { SearchState } from "@/lib/filters";

export type BookBookmark = {
  speciesId: string;
  scientificName: string;
};

export const MAP_FROM_BOOK_KEY = "fruitimap.map.fromBook";

export type MapFromBookPayload = {
  scope: FoodScope;
  search: SearchState;
};

const BOOKMARK_KEY = "fruitimap.book.bookmark";
const LAST_PAGE_KEY = "fruitimap.book.lastPage";

export type BookLastPage = {
  speciesId: string;
  scientificName: string;
  pageNumber: number;
};

export type BookView = "cover" | "front" | "catalog";
export type FrontPage = "widmung" | "einleitung" | "sprung";

function canUseStorage() {
  return typeof window !== "undefined";
}

export function readBookmark(): BookBookmark | null {
  if (!canUseStorage()) return null;
  try {
    const raw = window.localStorage.getItem(BOOKMARK_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as BookBookmark;
    if (!parsed?.speciesId || !parsed?.scientificName) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function writeBookmark(bookmark: BookBookmark) {
  if (!canUseStorage()) return;
  window.localStorage.setItem(BOOKMARK_KEY, JSON.stringify(bookmark));
}

export function clearBookmark() {
  if (!canUseStorage()) return;
  window.localStorage.removeItem(BOOKMARK_KEY);
}

export function readLastPage(): BookLastPage | null {
  if (!canUseStorage()) return null;
  try {
    const raw = window.localStorage.getItem(LAST_PAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as BookLastPage;
    if (!parsed?.speciesId || !parsed?.scientificName) return null;
    return {
      speciesId: parsed.speciesId,
      scientificName: parsed.scientificName,
      pageNumber: Number.isFinite(parsed.pageNumber) ? parsed.pageNumber : 1,
    };
  } catch {
    return null;
  }
}

export function writeLastPage(lastPage: BookLastPage) {
  if (!canUseStorage()) return;
  window.localStorage.setItem(LAST_PAGE_KEY, JSON.stringify(lastPage));
}

export function writeMapFromBook(payload: MapFromBookPayload) {
  if (!canUseStorage()) return;
  window.sessionStorage.setItem(MAP_FROM_BOOK_KEY, JSON.stringify(payload));
}

export function readMapFromBook(): MapFromBookPayload | null {
  if (!canUseStorage()) return null;
  try {
    const raw = window.sessionStorage.getItem(MAP_FROM_BOOK_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as MapFromBookPayload;
    if (!parsed?.search || typeof parsed.search.query !== "string") return null;
    return {
      scope: parsed.scope === "all" ? "all" : "fruits",
      search: {
        query: parsed.search.query ?? "",
        filters: parsed.search.filters ?? {},
        photoOnly: Boolean(parsed.search.photoOnly),
        speciesIds: Array.isArray(parsed.search.speciesIds)
          ? parsed.search.speciesIds
          : undefined,
        traitMode: parsed.search.traitMode === "strict" ? "strict" : "resilient",
      },
    };
  } catch {
    return null;
  }
}
