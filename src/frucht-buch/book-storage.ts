/** Lokales Lesezeichen und Buch-Stand für das Frucht-Buch. */

import { emptySearchState, type SearchState } from "@/lib/filters";
import type { FoodScope } from "@/lib/catalog/scope";

export type BookBookmark = {
  speciesId: string;
  scientificName: string;
};

export const MAP_FROM_BOOK_KEY = "fruitimap.map.fromBook";
export const BOOK_STREAM_KEY = "fruitimap.book.stream";
export const BOOK_THEME_KEY = "fruitimap.book.theme";

export type BookTheme = "light" | "dark";

export type MapFromBookPayload = {
  scope: FoodScope;
  search: SearchState;
};

export type BookStreamState = {
  scope: FoodScope;
  search: SearchState;
  bookmarkOnly: boolean;
  wishlistOnly: boolean;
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

export function readBookTheme(): BookTheme {
  if (!canUseStorage()) return "light";
  try {
    return window.localStorage.getItem(BOOK_THEME_KEY) === "dark" ? "dark" : "light";
  } catch {
    return "light";
  }
}

export function writeBookTheme(theme: BookTheme) {
  if (!canUseStorage()) return;
  window.localStorage.setItem(BOOK_THEME_KEY, theme);
}

export function emptyBookStreamState(): BookStreamState {
  return {
    scope: "fruits",
    search: emptySearchState(),
    bookmarkOnly: false,
    wishlistOnly: false,
  };
}

export function readBookStreamState(): BookStreamState {
  if (!canUseStorage()) return emptyBookStreamState();
  try {
    const raw = window.sessionStorage.getItem(BOOK_STREAM_KEY);
    if (!raw) return emptyBookStreamState();
    const parsed = JSON.parse(raw) as BookStreamState;
    return {
      scope: parsed.scope === "all" ? "all" : "fruits",
      search: {
        query: parsed.search?.query ?? "",
        filters: parsed.search?.filters ?? {},
        photoOnly: Boolean(parsed.search?.photoOnly),
        speciesIds: Array.isArray(parsed.search?.speciesIds)
          ? parsed.search.speciesIds
          : undefined,
        traitMode: parsed.search?.traitMode === "strict" ? "strict" : "resilient",
      },
      bookmarkOnly: Boolean(parsed.bookmarkOnly),
      wishlistOnly: Boolean(parsed.wishlistOnly),
    };
  } catch {
    return emptyBookStreamState();
  }
}

export function writeBookStreamState(state: BookStreamState) {
  if (!canUseStorage()) return;
  window.sessionStorage.setItem(BOOK_STREAM_KEY, JSON.stringify(state));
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
