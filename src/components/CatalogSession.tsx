"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { usePathname, useSearchParams } from "next/navigation";
import {
  catalogViewFromPath,
  DEFAULT_CATALOG_VIEW,
  type CatalogView,
} from "@/lib/catalog-view";
import { isBookCoverId, leafIdFromPath, isGenusOutlookId } from "@/lib/book-pages";
import { emptySearchState, intersectSpeciesIds, type SearchState } from "@/lib/filters";
import { listWishlist } from "@/lib/wishlist";
import {
  APP_LOCALE_PARAM,
  parseAppLocale,
  readAppLocale,
  subscribeAppLocale,
} from "@/lib/app-locale";
import {
  emptyBookStreamState,
  readBookmark,
  readBookStreamState,
  writeBookStreamState,
  type BookBookmark,
  type BookStreamState,
} from "@/frucht-buch/book-storage";

type CatalogSessionValue = {
  view: CatalogView;
  activeSpeciesId: string | null;
  setActiveSpeciesId: (speciesId: string | null) => void;
  stream: BookStreamState;
  setStream: (next: BookStreamState | ((prev: BookStreamState) => BookStreamState)) => void;
  bookmark: BookBookmark | null;
  refreshBookmark: () => void;
  wishlistIds: string[];
  refreshWishlist: () => void;
  effectiveSearch: SearchState;
  hydrated: boolean;
};

const CatalogSessionContext = createContext<CatalogSessionValue | null>(null);

const ACTIVE_SPECIES_KEY = "fruitimap.catalog.activeSpecies";

function readStoredSpeciesId(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.sessionStorage.getItem(ACTIVE_SPECIES_KEY);
  } catch {
    return null;
  }
}

function writeStoredSpeciesId(speciesId: string | null) {
  if (typeof window === "undefined") return;
  try {
    if (speciesId) window.sessionStorage.setItem(ACTIVE_SPECIES_KEY, speciesId);
    else window.sessionStorage.removeItem(ACTIVE_SPECIES_KEY);
  } catch {
    /* Session-Storage kann blockiert sein */
  }
}

export function CatalogSessionProvider({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [hydrated, setHydrated] = useState(false);
  const [activeSpeciesId, setActiveSpeciesIdState] = useState<string | null>(null);
  const [stream, setStreamState] = useState<BookStreamState>(emptyBookStreamState());
  const [bookmark, setBookmark] = useState<BookBookmark | null>(null);
  const [wishlistIds, setWishlistIds] = useState<string[]>([]);

  const view = catalogViewFromPath(pathname) ?? DEFAULT_CATALOG_VIEW;

  const refreshBookmark = useCallback(() => {
    setBookmark(readBookmark());
  }, []);

  const refreshWishlist = useCallback(() => {
    listWishlist()
      .then((rows) => setWishlistIds([...new Set(rows.map((row) => row.species_id))]))
      .catch(() => setWishlistIds([]));
  }, []);

  const setActiveSpeciesId = useCallback((speciesId: string | null) => {
    setActiveSpeciesIdState((prev) => (prev === speciesId ? prev : speciesId));
    writeStoredSpeciesId(speciesId);
  }, []);

  const setStream = useCallback(
    (next: BookStreamState | ((prev: BookStreamState) => BookStreamState)) => {
      setStreamState((prev) => {
        const resolved = typeof next === "function" ? next(prev) : next;
        writeBookStreamState(resolved);
        return resolved;
      });
    },
    [],
  );

  useEffect(() => {
    const stored = readBookStreamState();
    setStreamState({ ...stored, language: readAppLocale() });
    setBookmark(readBookmark());
    setActiveSpeciesIdState(readStoredSpeciesId());
    refreshWishlist();
    setHydrated(true);
    return subscribeAppLocale((locale) => {
      setStreamState((prev) => {
        if (prev.language === locale) return prev;
        const next = { ...prev, language: locale };
        writeBookStreamState(next);
        return next;
      });
    });
  }, [refreshWishlist]);

  useEffect(() => {
    const fromQuery = searchParams.get("species");
    const fromPath = leafIdFromPath(pathname);
    const nextId =
      fromQuery ||
      (fromPath && !isGenusOutlookId(fromPath) && !isBookCoverId(fromPath)
        ? fromPath
        : null);
    if (nextId) setActiveSpeciesId(nextId);
  }, [pathname, searchParams, setActiveSpeciesId]);

  useEffect(() => {
    if (!hydrated) return;
    const urlLang = searchParams.get(APP_LOCALE_PARAM);
    if (!urlLang) return;
    const locale = parseAppLocale(urlLang);
    setStreamState((prev) => {
      if (prev.language === locale) return prev;
      const next = { ...prev, language: locale };
      writeBookStreamState(next);
      return next;
    });
  }, [hydrated, searchParams]);

  const effectiveSearch = useMemo((): SearchState => {
    let speciesIds: string[] | undefined;
    if (stream.bookmarkOnly && bookmark) {
      speciesIds = [bookmark.speciesId];
    }
    if (stream.wishlistOnly) {
      speciesIds = intersectSpeciesIds(speciesIds, wishlistIds);
    }
    const next = speciesIds ? { ...stream.search, speciesIds } : stream.search;
    return { ...next, hideExcluded: true };
  }, [stream, bookmark, wishlistIds]);

  const value = useMemo<CatalogSessionValue>(
    () => ({
      view,
      activeSpeciesId,
      setActiveSpeciesId,
      stream,
      setStream,
      bookmark,
      refreshBookmark,
      wishlistIds,
      refreshWishlist,
      effectiveSearch: hydrated ? effectiveSearch : emptySearchState(),
      hydrated,
    }),
    [
      view,
      activeSpeciesId,
      setActiveSpeciesId,
      stream,
      setStream,
      bookmark,
      refreshBookmark,
      wishlistIds,
      refreshWishlist,
      effectiveSearch,
      hydrated,
    ],
  );

  return (
    <CatalogSessionContext.Provider value={value}>
      {children}
    </CatalogSessionContext.Provider>
  );
}

export function useCatalogSession() {
  const value = useContext(CatalogSessionContext);
  if (!value) {
    throw new Error("CatalogSession fehlt");
  }
  return value;
}

export function useCatalogSessionOptional() {
  return useContext(CatalogSessionContext);
}
