/** Lokales Lesezeichen und Buch-Stand für das Frucht-Buch. */

import { emptySearchState, type SearchState } from "@/lib/filters";
import type { FoodScope } from "@/lib/catalog/scope";
import {
  DEFAULT_BOOK_LANGUAGE,
  DEFAULT_BOOK_SORT,
  parseBookLanguage,
  parseBookSort,
  type BookSortMode,
} from "@/lib/book-sort";

export type BookBookmark = {
  speciesId: string;
  scientificName: string;
};

export const MAP_FROM_BOOK_KEY = "fruitimap.map.fromBook";
export const BOOK_STREAM_KEY = "fruitimap.book.stream";
export const BOOK_THEME_KEY = "fruitimap.book.theme";
export const BOOK_THEME_EVENT = "fruitimap:book-theme";
export const BOOK_FILTER_EVENT = "fruitimap:book-filters";
export const BOOK_OPEN_FILTERS_KEY = "fruitimap.book.openFilters";
export const BOOK_EXCLUDE_EVENT = "fruitimap:book-exclude";
export const BOOK_MEDIA_REFRESH_EVENT = "fruitimap:book-media-refresh";
export const BOOK_MEDIA_REFRESH_STATE_EVENT = "fruitimap:book-media-refresh-state";

export function requestBookExclude(speciesId: string) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent(BOOK_EXCLUDE_EVENT, { detail: { speciesId } }),
  );
}

export function subscribeBookExclude(
  listener: (speciesId: string) => void,
): () => void {
  if (typeof window === "undefined") return () => undefined;
  const onEvent = (event: Event) => {
    const speciesId = (event as CustomEvent<{ speciesId?: string }>).detail?.speciesId;
    if (speciesId) listener(speciesId);
  };
  window.addEventListener(BOOK_EXCLUDE_EVENT, onEvent);
  return () => window.removeEventListener(BOOK_EXCLUDE_EVENT, onEvent);
}

export function requestBookMediaRefresh(speciesId: string) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent(BOOK_MEDIA_REFRESH_EVENT, { detail: { speciesId } }),
  );
}

export function subscribeBookMediaRefresh(
  listener: (speciesId: string) => void,
): () => void {
  if (typeof window === "undefined") return () => undefined;
  const onEvent = (event: Event) => {
    const speciesId = (event as CustomEvent<{ speciesId?: string }>).detail?.speciesId;
    if (speciesId) listener(speciesId);
  };
  window.addEventListener(BOOK_MEDIA_REFRESH_EVENT, onEvent);
  return () => window.removeEventListener(BOOK_MEDIA_REFRESH_EVENT, onEvent);
}

export function publishBookMediaRefreshState(
  speciesId: string | null,
  marked: boolean,
) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent(BOOK_MEDIA_REFRESH_STATE_EVENT, {
      detail: { speciesId, marked },
    }),
  );
}

export function subscribeBookMediaRefreshState(
  listener: (speciesId: string | null, marked: boolean) => void,
): () => void {
  if (typeof window === "undefined") return () => undefined;
  const onEvent = (event: Event) => {
    const detail = (event as CustomEvent<{ speciesId?: string | null; marked?: boolean }>)
      .detail;
    listener(detail?.speciesId ?? null, Boolean(detail?.marked));
  };
  window.addEventListener(BOOK_MEDIA_REFRESH_STATE_EVENT, onEvent);
  return () => window.removeEventListener(BOOK_MEDIA_REFRESH_STATE_EVENT, onEvent);
}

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
  sort: BookSortMode;
  language: string;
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

export function applyBookTheme(theme: BookTheme) {
  if (typeof document === "undefined") return;
  document.documentElement.setAttribute("data-book-theme", theme);
}

export function writeBookTheme(theme: BookTheme) {
  if (!canUseStorage()) return;
  window.localStorage.setItem(BOOK_THEME_KEY, theme);
  applyBookTheme(theme);
  window.dispatchEvent(new CustomEvent<BookTheme>(BOOK_THEME_EVENT, { detail: theme }));
}

export function subscribeBookTheme(onChange: (theme: BookTheme) => void) {
  if (!canUseStorage()) return () => undefined;
  const onCustom = (event: Event) => {
    const detail = (event as CustomEvent<BookTheme>).detail;
    onChange(detail === "dark" ? "dark" : "light");
  };
  const onStorage = (event: StorageEvent) => {
    if (event.key !== BOOK_THEME_KEY) return;
    onChange(event.newValue === "dark" ? "dark" : "light");
  };
  window.addEventListener(BOOK_THEME_EVENT, onCustom);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(BOOK_THEME_EVENT, onCustom);
    window.removeEventListener("storage", onStorage);
  };
}

export function requestBookFilters() {
  if (!canUseStorage()) return;
  window.dispatchEvent(new Event(BOOK_FILTER_EVENT));
}

export function subscribeBookFilters(onOpen: () => void) {
  if (!canUseStorage()) return () => undefined;
  window.addEventListener(BOOK_FILTER_EVENT, onOpen);
  return () => window.removeEventListener(BOOK_FILTER_EVENT, onOpen);
}

export function emptyBookStreamState(): BookStreamState {
  return {
    scope: "fruits",
    search: emptySearchState(),
    bookmarkOnly: false,
    wishlistOnly: false,
    sort: DEFAULT_BOOK_SORT,
    language: DEFAULT_BOOK_LANGUAGE,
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
        photoOpen: Boolean(parsed.search?.photoOpen),
        fruitLikely: Boolean(parsed.search?.fruitLikely),
        speciesIds: Array.isArray(parsed.search?.speciesIds)
          ? parsed.search.speciesIds
          : undefined,
        traitMode: parsed.search?.traitMode === "strict" ? "strict" : "resilient",
        hideExcluded: true,
        reviewOnly: Boolean(parsed.search?.reviewOnly),
        mediaRefreshOnly: Boolean(parsed.search?.mediaRefreshOnly),
        coreOnly: Boolean(parsed.search?.coreOnly),
      },
      bookmarkOnly: Boolean(parsed.bookmarkOnly),
      wishlistOnly: Boolean(parsed.wishlistOnly),
      sort: parseBookSort(parsed.sort),
      language: parseBookLanguage(parsed.language),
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
        photoOpen: Boolean(parsed.search.photoOpen),
        fruitLikely: Boolean(parsed.search.fruitLikely),
        speciesIds: Array.isArray(parsed.search.speciesIds)
          ? parsed.search.speciesIds
          : undefined,
        traitMode: parsed.search.traitMode === "strict" ? "strict" : "resilient",
        hideExcluded: true,
        reviewOnly: Boolean(parsed.search.reviewOnly),
        mediaRefreshOnly: Boolean(parsed.search.mediaRefreshOnly),
        coreOnly: Boolean(parsed.search.coreOnly),
      },
    };
  } catch {
    return null;
  }
}
