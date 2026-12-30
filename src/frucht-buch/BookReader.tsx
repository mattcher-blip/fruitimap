"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type PointerEvent,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FoodScopeToggle } from "@/components/FoodScopeToggle";
import {
  fetchBookMeta,
  fetchBookPage,
  fetchBookStream,
  fetchCatalogSearch,
  fetchScopeCounts,
  fetchSetSpeciesExcluded,
  fetchSetSpeciesMediaRefresh,
  fetchSteckbrief,
} from "@/lib/catalog/client";
import { type FoodScope } from "@/lib/catalog/scope";
import { bookCopy, fillBookCopy, formatBookCount } from "@/lib/book-copy";
import {
  dampedDragX,
  isHorizontalLock,
  isHorizontalSwipe,
  isVerticalGesture,
} from "./page-swipe";
import type {
  BookLeafMeta,
  GenusOutlookPayload,
  TraitCoverage,
} from "@/lib/catalog/types";
import { hasSparseTraitFilter } from "@/lib/data-tiers";
import {
  emptySearchState,
  intersectSpeciesIds,
  type SearchState,
} from "@/lib/filters";
import {
  activeBookPages,
  bookPageHref,
  genusFromOutlookId,
  genusOutlookId,
  isBookCoverId,
  isGenusOutlookId,
  leafIdFromPath,
  withBookLanguage,
} from "@/lib/book-pages";
import { parseBookLanguage } from "@/lib/book-sort";
import { fruitMediaDisplayUrl, pickFruitPlate } from "@/lib/fruit-media";
import type { SpeciesSteckbrief } from "@/lib/species";
import { listWishlist } from "@/lib/wishlist";
import { readAppLocale, subscribeAppLocale } from "@/lib/app-locale";
import { useCatalogSessionOptional } from "@/components/CatalogSession";
import { DkBookLeaf } from "./DkBookLeaf";
import { MangoBookLeaf } from "./MangoBookLeaf";
import { MANGO_SPECIES_ID } from "@/lib/dk-cultivars";
import { BookCatalogBar } from "./BookCatalogBar";
import { BookReaderContext } from "./BookReaderContext";
import { BookSortSelect } from "./BookSortSelect";
import { GenusOutlookLeaf } from "./GenusOutlookLeaf";
import {
  applyBookTheme,
  BOOK_OPEN_FILTERS_KEY,
  emptyBookStreamState,
  subscribeBookExclude,
  subscribeBookMediaRefresh,
  publishBookMediaRefreshState,
  readBookmark,
  readBookStreamState,
  readBookTheme,
  subscribeBookFilters,
  subscribeBookTheme,
  writeBookStreamState,
  writeLastPage,
  writeMapFromBook,
  type BookBookmark,
  type BookStreamState,
  type BookTheme,
} from "./book-storage";
import styles from "./book-reader.module.css";

type SpeciesLeaf = {
  kind: "species";
  id: string;
  data: SpeciesSteckbrief;
  meta: BookLeafMeta;
};

type OutlookLeaf = {
  kind: "outlook";
  id: string;
  outlook: GenusOutlookPayload;
  meta: BookLeafMeta;
};

type LeafBundle = SpeciesLeaf | OutlookLeaf;

function resetReaderScroll() {
  window.scrollTo({ left: 0 });
  document.documentElement.scrollLeft = 0;
  document.body.scrollLeft = 0;
  document
    .querySelectorAll<HTMLElement>(
      "[data-book-reader], [data-book-stage], [data-book-track]",
    )
    .forEach((node) => {
      node.scrollLeft = 0;
    });
}

function metaFromStreamIds(
  leafId: string,
  streamIds: string[],
): BookLeafMeta | null {
  const pages = activeBookPages(streamIds);
  const index = pages.indexOf(leafId);
  if (index < 0) return null;
  return {
    pageNumber: index + 1,
    pageCount: pages.length,
    prevId: pages[index - 1] ?? null,
    nextId: pages[index + 1] ?? null,
  };
}

function prefetchLeafMedia(bundle: LeafBundle): Promise<void> {
  if (bundle.kind !== "species") return Promise.resolve();
  const plate = pickFruitPlate(bundle.data.media);
  const url = fruitMediaDisplayUrl(plate?.url, "medium") ?? plate?.url;
  if (!url) return Promise.resolve();
  return new Promise((resolve) => {
    const image = new Image();
    image.decoding = "async";
    image.onload = () => resolve();
    image.onerror = () => resolve();
    image.src = url;
    if (image.complete) resolve();
  });
}

type BookReaderProps = {
  initialData?: SpeciesSteckbrief;
  initialOutlook?: GenusOutlookPayload;
  initialMeta: BookLeafMeta;
  initialLanguage?: string;
  onLeaveToCover?: () => void;
  onPageChange?: (pageNumber: number) => void;
};

function streamWithLanguage(language?: string): BookStreamState {
  return {
    ...emptyBookStreamState(),
    language: parseBookLanguage(language),
  };
}

function effectiveSearchOf(
  state: BookStreamState,
  bookmark: BookBookmark | null,
  wishlistIds: string[],
): SearchState {
  let speciesIds: string[] | undefined;
  if (state.bookmarkOnly && bookmark) {
    speciesIds = [bookmark.speciesId];
  }
  if (state.wishlistOnly) {
    speciesIds = intersectSpeciesIds(speciesIds, wishlistIds);
  }
  return speciesIds ? { ...state.search, speciesIds } : state.search;
}

function initialLeaf(
  initialData: SpeciesSteckbrief | undefined,
  initialOutlook: GenusOutlookPayload | undefined,
  initialMeta: BookLeafMeta,
): LeafBundle {
  if (initialOutlook) {
    return {
      kind: "outlook",
      id: genusOutlookId(initialOutlook.genus),
      outlook: initialOutlook,
      meta: initialMeta,
    };
  }
  if (!initialData) {
    throw new Error("Buchseite ohne Inhalt");
  }
  return {
    kind: "species",
    id: initialData.species.id,
    data: initialData,
    meta: initialMeta,
  };
}

function leafLabel(bundle: LeafBundle): string {
  return bundle.kind === "species"
    ? bundle.data.species.scientific_name
    : bundle.outlook.title;
}

function leafCacheKey(leafId: string, language: string): string {
  return `${parseBookLanguage(language)}:${leafId}`;
}

function BookLeafView({
  bundle,
  interactive,
  onPrev,
  onNext,
  sort,
  filters,
  language,
  sheet = 0,
  onPageCount,
}: {
  bundle: LeafBundle;
  interactive: boolean;
  onPrev?: () => void;
  onNext?: () => void;
  sort: BookStreamState["sort"];
  filters: SearchState["filters"];
  language: string;
  sheet?: number;
  onPageCount?: (count: number) => void;
}) {
  if (bundle.kind === "outlook") {
    return (
      <GenusOutlookLeaf
        outlook={bundle.outlook}
        meta={bundle.meta}
        interactive={interactive}
        onPrev={onPrev}
        onNext={onNext}
        language={language}
      />
    );
  }
  if (bundle.data.profile.excluded) {
    const copy = bookCopy(language);
    return (
      <article className={styles.emptyLeaf}>
        <p className={styles.emptyKicker}>{bundle.data.species.scientific_name}</p>
        <h1 className={styles.emptyTitle}>{copy.excludedNotice}</h1>
        <p className={styles.emptyText}>{copy.excludedNoticeHint}</p>
        {interactive ? (
          <Link href={withBookLanguage("/frucht-buch", language)} className={styles.navBtn}>
            {copy.excludedBack}
          </Link>
        ) : null}
      </article>
    );
  }
  if (bundle.data.species.id === MANGO_SPECIES_ID) {
    return (
      <MangoBookLeaf
        data={bundle.data}
        meta={bundle.meta}
        sheet={sheet}
        interactive={interactive}
        language={language}
        onPageCount={onPageCount}
      />
    );
  }
  return (
    <DkBookLeaf
      data={bundle.data}
      meta={bundle.meta}
      sheet={sheet}
      interactive={interactive}
      language={language}
      onPageCount={onPageCount}
    />
  );
}

export function BookReader({
  initialData,
  initialOutlook,
  initialMeta,
  initialLanguage,
  onLeaveToCover,
  onPageChange,
}: BookReaderProps) {
  const router = useRouter();
  const session = useCatalogSessionOptional();
  const startLeaf = initialLeaf(initialData, initialOutlook, initialMeta);
  const cache = useRef(new Map<string, LeafBundle>());
  const startX = useRef<number | null>(null);
  const startY = useRef<number | null>(null);
  const axisLock = useRef<"x" | "y" | null>(null);
  const dragXRef = useRef(0);
  const dragYRef = useRef(0);
  const lastMoveX = useRef(0);
  const lastMoveT = useRef(0);
  const velocityX = useRef(0);
  const ssrLeafId = useRef(startLeaf.id);
  const currentIdRef = useRef(startLeaf.id);
  const streamRef = useRef<BookStreamState>(streamWithLanguage(initialLanguage));
  const streamReadyRef = useRef(false);
  const effectiveSearchRef = useRef<SearchState>(emptySearchState());
  const showLeafRef = useRef<(leafId: string) => Promise<void>>(async () => undefined);
  const streamIdsRef = useRef<string[] | null>(null);
  const localExcludedRef = useRef(new Set<string>());
  const loadSeqRef = useRef(0);
  const [current, setCurrent] = useState<LeafBundle>(startLeaf);
  const [prev, setPrev] = useState<LeafBundle | null>(null);
  const [next, setNext] = useState<LeafBundle | null>(null);
  const [jump, setJump] = useState(String(initialMeta.pageNumber));
  const [jumpOpen, setJumpOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [awaitingId, setAwaitingId] = useState<string | null>(null);
  const [mediaRefreshToast, setMediaRefreshToast] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sheet, setSheet] = useState(0);
  const sheetRef = useRef(0);
  const [leafPages, setLeafPages] = useState(1);
  const leafPagesRef = useRef(1);
  const mediaRefreshToastTimer = useRef<number | null>(null);
  const mediaRefreshInFlight = useRef(false);
  const currentRef = useRef<LeafBundle>(startLeaf);
  const pagePatchRef = useRef<{
    leafId: string;
    pageCount: number;
    pageNumber: number;
  } | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [stream, setStream] = useState<BookStreamState>(() =>
    streamWithLanguage(initialLanguage),
  );
  const [streamIds, setStreamIds] = useState<string[] | null>(null);
  const [streamReady, setStreamReady] = useState(false);
  const [coverage, setCoverage] = useState<TraitCoverage | null>(null);
  const [bookmark, setBookmark] = useState<BookBookmark | null>(null);
  const [wishlistIds, setWishlistIds] = useState<string[]>([]);
  const [fruitsCount, setFruitsCount] = useState<number | null>(null);
  const [allCount, setAllCount] = useState<number | null>(null);
  const [emptyStream, setEmptyStream] = useState(false);
  const [theme, setTheme] = useState<BookTheme>("light");
  const [filtersOpen, setFiltersOpen] = useState(false);

  const remember = useCallback((bundle: LeafBundle, language: string) => {
    cache.current.set(leafCacheKey(bundle.id, language), bundle);
  }, []);

  const loadLeaf = useCallback(
    async (leafId: string): Promise<LeafBundle> => {
      const streamState = streamRef.current;
      const language = streamReadyRef.current
        ? streamState.language
        : readAppLocale();
      const hit = cache.current.get(leafCacheKey(leafId, language));
      const search = effectiveSearchRef.current;
      const metaRequest = {
        speciesId: leafId,
        scope: streamState.scope,
        search,
        sort: streamState.sort,
        language,
      };

      if (isBookCoverId(leafId)) {
        throw new Error("cover");
      }

      if (isGenusOutlookId(leafId)) {
        const meta = await fetchBookMeta(metaRequest);
        if (!meta.outlook) {
          throw new Error(bookCopy(language).outlookLoadError);
        }
        const bundle: OutlookLeaf = {
          kind: "outlook",
          id: leafId,
          outlook: meta.outlook,
          meta,
        };
        remember(bundle, language);
        return bundle;
      }

      if (hit && hit.kind === "species" && streamReadyRef.current) {
        const meta = await fetchBookMeta(metaRequest);
        const bundle: SpeciesLeaf = { kind: "species", id: leafId, data: hit.data, meta };
        remember(bundle, language);
        return bundle;
      }
      const [result, meta] = await Promise.all([
        hit && hit.kind === "species"
          ? Promise.resolve({ data: hit.data, meta: hit.meta })
          : fetchSteckbrief(leafId, {
              locale: language,
              includeMeta: !streamReadyRef.current,
            }),
        streamReadyRef.current
          ? fetchBookMeta(metaRequest)
          : Promise.resolve(null),
      ]);
      const bundle: SpeciesLeaf = {
        kind: "species",
        id: leafId,
        data: result.data,
        meta: meta ??
          result.meta ?? {
            pageNumber: 1,
            pageCount: 1,
            prevId: null,
            nextId: null,
          },
      };
      remember(bundle, language);
      return bundle;
    },
    [remember],
  );

  const withPagePatch = useCallback((meta: BookLeafMeta, leafId: string): BookLeafMeta => {
    const local = streamIdsRef.current
      ? metaFromStreamIds(leafId, streamIdsRef.current)
      : null;
    const base = local ? { ...meta, ...local } : meta;
    const patch = pagePatchRef.current;
    if (!patch) return base;
    const pageCount = patch.pageCount;
    const pageNumber = patch.leafId === leafId ? patch.pageNumber : base.pageNumber;
    if (pageCount === base.pageCount && pageNumber === base.pageNumber) return base;
    return { ...base, pageCount, pageNumber };
  }, []);

  const applyLeaf = useCallback(
    (bundle: LeafBundle) => {
      const meta = withPagePatch(bundle.meta, bundle.id);
      const nextBundle = { ...bundle, meta };
      currentIdRef.current = nextBundle.id;
      setCurrent(nextBundle);
      setAwaitingId(null);
      setJump(String(Math.max(meta.pageNumber, 1)));
      onPageChange?.(Math.max(meta.pageNumber, 1));
      setEmptyStream(false);
      const href = bookPageHref(bundle.id, streamRef.current.language);
      window.history.replaceState(window.history.state, "", href);
      router.replace(href, { scroll: false });
      writeLastPage({
        speciesId: nextBundle.id,
        scientificName: leafLabel(nextBundle),
        pageNumber: meta.pageNumber || 1,
      });
      if (!isGenusOutlookId(nextBundle.id)) session?.setActiveSpeciesId(nextBundle.id);
      resetReaderScroll();
      void prefetchLeafMedia(nextBundle);
    },
    [onPageChange, router, session?.setActiveSpeciesId, withPagePatch],
  );

  const showLeaf = useCallback(
    async (leafId: string) => {
      setError(null);
      resetReaderScroll();
      const seq = ++loadSeqRef.current;
      try {
        if (leafId === currentIdRef.current) {
          applyTrackX(0);
          return;
        }
        if (isBookCoverId(leafId)) {
          onLeaveToCover?.();
          applyTrackX(0);
          return;
        }
        const language = streamReadyRef.current
          ? streamRef.current.language
          : readAppLocale();
        const cached = cache.current.get(leafCacheKey(leafId, language));
        if (cached) {
          applyLeaf(cached);
          setPending(false);
          setAwaitingId(null);
          applyTrackX(0);
          void loadLeaf(leafId)
            .then((fresh) => {
              if (loadSeqRef.current === seq && currentIdRef.current === leafId) {
                applyLeaf(fresh);
              }
            })
            .catch(() => undefined);
          return;
        }
        setPending(true);
        setAwaitingId(leafId);
        const bundle = await loadLeaf(leafId);
        if (loadSeqRef.current !== seq) return;
        applyLeaf(bundle);
      } catch (err) {
        if (loadSeqRef.current !== seq) return;
        setAwaitingId(null);
        setError(
          err instanceof Error
            ? err.message
            : bookCopy(streamRef.current.language).loadPageError,
        );
      } finally {
        if (loadSeqRef.current === seq) {
          setPending(false);
          applyTrackX(0);
          resetReaderScroll();
        }
      }
    },
    [applyLeaf, loadLeaf, onLeaveToCover],
  );

  useEffect(() => {
    currentIdRef.current = current.id;
    currentRef.current = current;
    showLeafRef.current = showLeaf;
  }, [current, showLeaf]);

  useLayoutEffect(() => {
    sheetRef.current = 0;
    setSheet(0);
    leafPagesRef.current = 1;
    setLeafPages(1);
  }, [current.id]);

  const rememberStreamIds = useCallback((ids: string[]) => {
    streamIdsRef.current = ids;
    setStreamIds(ids);
  }, []);

  const overlayStreamMeta = useCallback(
    (leaf: LeafBundle, ids: string[] | null): LeafBundle => {
      if (!ids) return leaf;
      const local = metaFromStreamIds(leaf.id, ids);
      if (!local) return leaf;
      return { ...leaf, meta: { ...leaf.meta, ...local } };
    },
    [],
  );

  useEffect(() => {
    return subscribeBookExclude((speciesId) => {
      const leaf = currentRef.current;
      if (leaf.kind !== "species" || leaf.id !== speciesId) return;
      const dropFromStream = true;
      const currentIds = streamIdsRef.current;
      const localIndex = currentIds?.indexOf(speciesId) ?? -1;
      const nextIds =
        dropFromStream && currentIds
          ? currentIds.filter((id) => id !== speciesId)
          : currentIds;
      if (dropFromStream && nextIds) rememberStreamIds(nextIds);
      if (dropFromStream) localExcludedRef.current.add(speciesId);

      const localMeta = nextIds ? metaFromStreamIds(leaf.id, nextIds) : null;
      const nextId =
        dropFromStream && nextIds && localIndex >= 0
          ? nextIds[localIndex] ?? null
          : leaf.meta.nextId;
      const prevId =
        dropFromStream && nextIds && localIndex >= 0
          ? localIndex > 0
            ? nextIds[localIndex - 1]
            : leaf.meta.prevId
          : leaf.meta.prevId;
      const optimisticCount = dropFromStream
        ? Math.max(1, (nextIds?.length ?? leaf.meta.pageCount - 1) + 1)
        : leaf.meta.pageCount;
      const target =
        nextId && !isBookCoverId(nextId)
          ? nextId
          : prevId && !isBookCoverId(prevId)
            ? prevId
            : null;
      const optimisticPage = target && target === nextId
        ? leaf.meta.pageNumber
        : Math.max(1, leaf.meta.pageNumber - 1);

      pagePatchRef.current =
        dropFromStream && target && !nextIds
          ? { leafId: target, pageCount: optimisticCount, pageNumber: optimisticPage }
          : null;
      setError(null);
      setPending(false);
      setAwaitingId(null);
      setPrev(null);
      setNext(null);
      setCurrent((prevLeaf) =>
        prevLeaf.id === speciesId
          ? {
              ...prevLeaf,
              meta: {
                ...prevLeaf.meta,
                pageCount: localMeta?.pageCount ?? optimisticCount,
              },
            }
          : overlayStreamMeta(prevLeaf, nextIds ?? null),
      );
      cache.current.delete(leafCacheKey(speciesId, streamRef.current.language));
      if (target) void showLeafRef.current(target);
      else onLeaveToCover?.();

      void fetchSetSpeciesExcluded(speciesId, true).catch((err: unknown) => {
        localExcludedRef.current.delete(speciesId);
        if (dropFromStream) {
          const restored = [...(streamIdsRef.current ?? currentIds ?? [])];
          if (!restored.includes(speciesId)) {
            const insertAt = localIndex >= 0 ? Math.min(localIndex, restored.length) : restored.length;
            restored.splice(insertAt, 0, speciesId);
          }
          rememberStreamIds(restored);
        }
        pagePatchRef.current = null;
        setError(
          err instanceof Error ? err.message : bookCopy(streamRef.current.language).excludeError,
        );
        void showLeafRef.current(speciesId);
      });
    });
  }, [onLeaveToCover, overlayStreamMeta, rememberStreamIds]);

  useEffect(() => {
    if (current.kind !== "species") {
      publishBookMediaRefreshState(null, false);
      return;
    }
    publishBookMediaRefreshState(
      current.id,
      Boolean(current.data.profile.needs_media_refresh),
    );
  }, [current]);

  useEffect(() => {
    return subscribeBookMediaRefresh((speciesId) => {
      const leaf = currentRef.current;
      if (leaf.kind !== "species" || leaf.id !== speciesId) return;
      if (mediaRefreshInFlight.current) return;
      const previous = Boolean(leaf.data.profile.needs_media_refresh);
      const nextMarked = !previous;
      const copyNow = bookCopy(streamRef.current.language);
      const patchMarked = (marked: boolean) => {
        setCurrent((prevLeaf) =>
          prevLeaf.kind === "species" && prevLeaf.id === speciesId
            ? {
                ...prevLeaf,
                data: {
                  ...prevLeaf.data,
                  profile: {
                    ...prevLeaf.data.profile,
                    needs_media_refresh: marked,
                  },
                },
              }
            : prevLeaf,
        );
        publishBookMediaRefreshState(speciesId, marked);
      };
      patchMarked(nextMarked);
      setError(null);
      setMediaRefreshToast(nextMarked ? copyNow.mediaRefreshOn : copyNow.mediaRefreshOff);
      if (mediaRefreshToastTimer.current) {
        window.clearTimeout(mediaRefreshToastTimer.current);
      }
      mediaRefreshToastTimer.current = window.setTimeout(
        () => setMediaRefreshToast(null),
        3200,
      );
      mediaRefreshInFlight.current = true;
      cache.current.clear();
      void fetchSetSpeciesMediaRefresh(speciesId, nextMarked)
        .then(async () => {
          if (!(streamRef.current.search.mediaRefreshOnly && !nextMarked)) return;
          const refreshId = currentIdRef.current;
          if (!refreshId || isBookCoverId(refreshId)) return;
          try {
            const meta = await fetchBookMeta({
              speciesId: refreshId,
              scope: streamRef.current.scope,
              search: effectiveSearchRef.current,
              sort: streamRef.current.sort,
              language: streamRef.current.language,
            });
            setCurrent((prevLeaf) =>
              prevLeaf.id === refreshId ? { ...prevLeaf, meta } : prevLeaf,
            );
            setJump(String(Math.max(meta.pageNumber, 1)));
            onPageChange?.(Math.max(meta.pageNumber, 1));
          } catch {
            // The mark is already saved; page numbers refresh on the next load.
          }
        })
        .catch((err: unknown) => {
          patchMarked(previous);
          setMediaRefreshToast(null);
          setError(err instanceof Error ? err.message : copyNow.mediaRefreshError);
        })
        .finally(() => {
          mediaRefreshInFlight.current = false;
        });
    });
  }, [onPageChange]);

  const readerNav = useMemo(
    () => ({
      jumpToSpecies: (speciesId: string) => {
        void showLeaf(speciesId);
      },
      openPageJump: () => {
        setJump(String(current.meta.pageNumber || 1));
        setJumpOpen(true);
      },
    }),
    [showLeaf, current.meta.pageNumber],
  );

  useEffect(() => {
    const bundle = initialLeaf(initialData, initialOutlook, initialMeta);
    remember(bundle, parseBookLanguage(initialLanguage ?? readAppLocale()));
    writeLastPage({
      speciesId: bundle.id,
      scientificName: leafLabel(bundle),
      pageNumber: initialMeta.pageNumber,
    });
    if (!isGenusOutlookId(bundle.id)) session?.setActiveSpeciesId(bundle.id);
    onPageChange?.(Math.max(initialMeta.pageNumber, 1));
  }, [initialData, initialOutlook, initialLanguage, initialMeta, onPageChange, remember, session?.setActiveSpeciesId]);

  useEffect(() => {
    const nextId = initialData?.species.id ?? (initialOutlook ? genusOutlookId(initialOutlook.genus) : "");
    if (!nextId) return;
    ssrLeafId.current = nextId;
    const bundle = initialLeaf(initialData, initialOutlook, initialMeta);
    remember(bundle, parseBookLanguage(initialLanguage ?? readAppLocale()));
    setCurrent(bundle);
    setJump(String(initialMeta.pageNumber));
  }, [initialData, initialLanguage, initialOutlook, initialMeta, remember]);

  useEffect(() => {
    setBookmark(readBookmark());
    setStream({
      ...(session?.hydrated ? session.stream : readBookStreamState()),
      language: readAppLocale(),
    });
    listWishlist()
      .then((rows) => setWishlistIds([...new Set(rows.map((row) => row.species_id))]))
      .catch(() => setWishlistIds([]));
    fetchScopeCounts()
      .then((counts) => {
        setFruitsCount(counts.fruits);
        setAllCount(counts.all);
      })
      .catch(() => undefined);
    const currentTheme = readBookTheme();
    setTheme(currentTheme);
    applyBookTheme(currentTheme);
    setStreamReady(true);
    const stopTheme = subscribeBookTheme((nextTheme) => {
      setTheme(nextTheme);
      applyBookTheme(nextTheme);
    });
    if (window.sessionStorage.getItem(BOOK_OPEN_FILTERS_KEY) === "1") {
      window.sessionStorage.removeItem(BOOK_OPEN_FILTERS_KEY);
      setFiltersOpen(true);
    }
    const stopFilters = subscribeBookFilters(() => setFiltersOpen((open) => !open));
    const stopLocale = subscribeAppLocale((locale) => {
      cache.current.clear();
      setPrev(null);
      setNext(null);
      setStream((prev) =>
        prev.language === locale ? prev : { ...prev, language: locale },
      );
    });
    return () => {
      stopTheme();
      stopFilters();
      stopLocale();
    };
  }, []);

  useEffect(() => {
    if (!filtersOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setFiltersOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [filtersOpen]);

  const effectiveSearch = useMemo(
    () => effectiveSearchOf(stream, bookmark, wishlistIds),
    [stream, bookmark, wishlistIds],
  );

  useEffect(() => {
    streamRef.current = stream;
    streamReadyRef.current = streamReady;
    effectiveSearchRef.current = effectiveSearch;
  }, [stream, streamReady, effectiveSearch]);

  useEffect(() => {
    if (!session?.hydrated || !streamReady) return;
    setStream((prev) =>
      JSON.stringify(prev) === JSON.stringify(session.stream) ? prev : session.stream,
    );
  }, [session?.hydrated, session?.stream, streamReady]);

  useEffect(() => {
    if (!streamReady) return;
    let cancelled = false;
    fetchBookStream({
      scope: stream.scope,
      search: effectiveSearch,
      sort: stream.sort,
      language: stream.language,
    })
      .then((result) => {
        if (cancelled) return;
        const ids = result.ids.filter((id) => !localExcludedRef.current.has(id));
        rememberStreamIds(ids);
        setCurrent((prevLeaf) => overlayStreamMeta(prevLeaf, ids));
        setPrev((prevLeaf) => (prevLeaf ? overlayStreamMeta(prevLeaf, ids) : prevLeaf));
        setNext((nextLeaf) => (nextLeaf ? overlayStreamMeta(nextLeaf, ids) : nextLeaf));
        const shown = overlayStreamMeta(currentRef.current, ids);
        setJump(String(Math.max(shown.meta.pageNumber, 1)));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [effectiveSearch, overlayStreamMeta, rememberStreamIds, stream.language, stream.scope, stream.sort, streamReady, stream.search.hideExcluded]);

  useEffect(() => {
    if (!streamReady) return;
    writeBookStreamState(stream);
    session?.setStream(stream);
    let cancelled = false;
    const handle = window.setTimeout(() => {
      fetchBookMeta({
        speciesId: currentIdRef.current,
        scope: stream.scope,
        search: effectiveSearch,
        sort: stream.sort,
        language: stream.language,
      })
        .then(async (meta) => {
          if (cancelled) return;
          setCoverage(meta.coverage ?? null);
          if (meta.pageCount === 0) {
            setEmptyStream(true);
            setPrev(null);
            setNext(null);
            return;
          }
          setEmptyStream(false);
          setCurrent((prevLeaf) => {
            const shown = withPagePatch(meta, prevLeaf.id);
            if (prevLeaf.kind === "outlook" && meta.outlook) {
              return { ...prevLeaf, outlook: meta.outlook, meta: shown };
            }
            return { ...prevLeaf, meta: shown };
          });
          setJump(String(Math.max(withPagePatch(meta, currentIdRef.current).pageNumber, 1)));
          if (
            meta.pageNumber <= 0 &&
            isGenusOutlookId(currentIdRef.current) &&
            !stream.search.query.trim() &&
            Object.keys(stream.search.filters ?? {}).length === 0 &&
            !stream.search.photoOnly &&
            !stream.search.photoOpen &&
            !stream.search.fruitLikely &&
            !stream.search.mediaRefreshOnly &&
            !stream.search.coreOnly &&
            !stream.search.speciesIds?.length &&
            !stream.bookmarkOnly &&
            !stream.wishlistOnly
          ) {
            const genus = genusFromOutlookId(currentIdRef.current);
            void fetchCatalogSearch({
              scope: stream.scope,
              search: { query: genus, filters: {}, traitMode: "resilient" },
              page: 1,
              pageSize: 12,
              language: stream.language,
            })
              .then((result) => {
                if (cancelled) return;
                const needle = genus.trim().toLowerCase();
                const match =
                  result.items.find(
                    (item) => item.genus.trim().toLowerCase() === needle,
                  ) ?? result.items[0];
                if (match) void showLeafRef.current(match.id);
              })
              .catch(() => undefined);
          }
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          setError(
            err instanceof Error ? err.message : bookCopy(stream.language).streamError,
          );
        });
    }, 220);
    return () => {
      cancelled = true;
      window.clearTimeout(handle);
    };
  }, [streamReady, stream, effectiveSearch, withPagePatch]);

  useEffect(() => {
    if (!streamReady) return;
    const leafId = currentIdRef.current;
    if (!leafId || isGenusOutlookId(leafId)) return;
    let cancelled = false;
    fetchSteckbrief(leafId, { locale: stream.language, includeMeta: false })
      .then((result) => {
        if (cancelled) return;
        setCurrent((prevLeaf) => {
          if (prevLeaf.kind !== "species" || prevLeaf.id !== leafId) return prevLeaf;
          const nextLeaf = { ...prevLeaf, data: result.data };
          remember(nextLeaf, stream.language);
          return nextLeaf;
        });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [remember, stream.language, streamReady]);

  useEffect(() => {
    let cancelled = false;
    async function prefetch() {
      const prevId = current.meta.prevId;
      const nextId = current.meta.nextId;
      const [prevLeaf, nextLeaf] = await Promise.all([
        prevId && !isBookCoverId(prevId)
          ? loadLeaf(prevId).catch(() => null)
          : Promise.resolve(null),
        nextId ? loadLeaf(nextId).catch(() => null) : Promise.resolve(null),
      ]);
      const prevPrevId = prevLeaf?.meta.prevId ?? null;
      const nextNextId = nextLeaf?.meta.nextId ?? null;
      const [prevPrevLeaf, nextNextLeaf] = await Promise.all([
        prevPrevId && !isBookCoverId(prevPrevId)
          ? loadLeaf(prevPrevId).catch(() => null)
          : Promise.resolve(null),
        nextNextId ? loadLeaf(nextNextId).catch(() => null) : Promise.resolve(null),
      ]);
      if (cancelled) return;
      setPrev(prevLeaf);
      setNext(nextLeaf);
      const keep = new Set(
        [current.id, prevId, nextId, prevPrevId, nextNextId]
          .filter(Boolean)
          .map((id) => leafCacheKey(id as string, streamRef.current.language)),
      );
      for (const key of cache.current.keys()) {
        if (!keep.has(key)) cache.current.delete(key);
      }
      if (prevLeaf) void prefetchLeafMedia(prevLeaf);
      if (nextLeaf) void prefetchLeafMedia(nextLeaf);
      if (prevPrevLeaf) void prefetchLeafMedia(prevPrevLeaf);
      if (nextNextLeaf) void prefetchLeafMedia(nextNextLeaf);
    }
    if (streamReady && !emptyStream) void prefetch();
    return () => {
      cancelled = true;
    };
  }, [current, loadLeaf, emptyStream, streamReady, stream.language]);

  useEffect(() => {
    const onPop = () => {
      const id = leafIdFromPath(window.location.pathname);
      if (id && isBookCoverId(id)) {
        onLeaveToCover?.();
        return;
      }
      if (id && id !== current.id) void showLeaf(id);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [current.id, showLeaf]);

  function neighborId(direction: -1 | 1): string | null {
    const ids = streamIdsRef.current ?? streamIds;
    if (ids) {
      const pages = activeBookPages(ids);
      const index = pages.indexOf(current.id);
      if (index >= 0) return pages[index + direction] ?? null;
    }
    return direction < 0 ? current.meta.prevId : current.meta.nextId;
  }

  function speciesLeafActive(): boolean {
    return current.kind === "species" && !current.data.profile.excluded;
  }

  const onLeafPageCount = useCallback((count: number) => {
    const nextCount = Math.max(1, count);
    leafPagesRef.current = nextCount;
    setLeafPages(nextCount);
    if (sheetRef.current > nextCount - 1) {
      sheetRef.current = nextCount - 1;
      setSheet(nextCount - 1);
    }
  }, []);

  function goPrev() {
    if (speciesLeafActive() && sheetRef.current > 0) {
      const nextSheet = sheetRef.current - 1;
      sheetRef.current = nextSheet;
      setSheet(nextSheet);
      return;
    }
    const prevId = neighborId(-1);
    if (prevId) {
      void showLeaf(prevId);
      return;
    }
    onLeaveToCover?.();
  }

  function goNext() {
    if (speciesLeafActive() && sheetRef.current < leafPagesRef.current - 1) {
      const nextSheet = sheetRef.current + 1;
      sheetRef.current = nextSheet;
      setSheet(nextSheet);
      return;
    }
    const nextId = neighborId(1);
    if (emptyStream && nextId) {
      void showLeaf(nextId);
      return;
    }
    if (nextId) void showLeaf(nextId);
  }

  async function onJump(event: FormEvent) {
    event.preventDefault();
    const rawPage = Number(jump);
    if (!Number.isFinite(rawPage)) return;
    const ids = streamIdsRef.current ?? streamIds;
    const maxPage = Math.max(
      ids ? activeBookPages(ids).length : current.meta.pageCount,
      1,
    );
    const page = Math.min(Math.max(1, Math.round(rawPage)), maxPage);
    setJump(String(page));
    setError(null);
    try {
      if (ids) {
        const leafId = activeBookPages(ids)[page - 1];
        if (!leafId || isBookCoverId(leafId) || page === 1) {
          onLeaveToCover?.();
          setJumpOpen(false);
          return;
        }
        await showLeaf(leafId);
        setJumpOpen(false);
        return;
      }
      setPending(true);
      const ref = await fetchBookPage(page, stream.scope !== "all", {
        scope: stream.scope,
        search: effectiveSearch,
        sort: stream.sort,
        language: stream.language,
      });
      if (ref.kind === "cover" || isBookCoverId(ref.speciesId) || page === 1) {
        onLeaveToCover?.();
        setJumpOpen(false);
        setPending(false);
        return;
      }
      await showLeaf(ref.speciesId);
      setJumpOpen(false);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : bookCopy(stream.language).jumpError,
      );
      setPending(false);
    }
  }

  function applyTrackX(x: number, dragging = false) {
    const node = trackRef.current;
    if (!node) return;
    node.style.transform = `translate3d(${x}px, 0, 0)`;
    node.classList.toggle(styles.trackDragging, dragging);
  }

  function resetSwipe() {
    startX.current = null;
    startY.current = null;
    axisLock.current = null;
    dragXRef.current = 0;
    dragYRef.current = 0;
    velocityX.current = 0;
    applyTrackX(0);
    trackRef.current?.parentElement?.removeAttribute("data-swiping");
  }

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    const target = event.target as HTMLElement;
    if (target.closest("input, textarea, button, a, summary, select")) return;
    startX.current = event.clientX;
    startY.current = event.clientY;
    axisLock.current = null;
    dragXRef.current = 0;
    dragYRef.current = 0;
    lastMoveX.current = event.clientX;
    lastMoveT.current = event.timeStamp;
    velocityX.current = 0;
    applyTrackX(0);
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    if (startX.current == null || startY.current == null) return;
    const dx = event.clientX - startX.current;
    const dy = event.clientY - startY.current;
    dragYRef.current = dy;
    if (!axisLock.current) {
      if (isVerticalGesture(dx, dy)) {
        axisLock.current = "y";
        applyTrackX(0);
        return;
      }
      if (!isHorizontalLock(dx, dy)) return;
      axisLock.current = "x";
      event.currentTarget.setAttribute("data-swiping", "x");
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {
        // Capture can fail for synthetic or already-released pointers.
      }
      applyTrackX(0, true);
    }
    if (axisLock.current !== "x") return;
    event.preventDefault();
    const dt = Math.max(1, event.timeStamp - lastMoveT.current);
    velocityX.current = (event.clientX - lastMoveX.current) / dt;
    lastMoveX.current = event.clientX;
    lastMoveT.current = event.timeStamp;
    dragXRef.current = dx;
    applyTrackX(dampedDragX(dx), true);
  }

  function onPointerUp() {
    if (startX.current == null) return;
    const dx = dragXRef.current;
    const dy = dragYRef.current;
    const swiped =
      axisLock.current === "x" && isHorizontalSwipe(dx, dy, velocityX.current);
    startX.current = null;
    startY.current = null;
    axisLock.current = null;
    dragXRef.current = 0;
    dragYRef.current = 0;
    velocityX.current = 0;
    applyTrackX(0);
    trackRef.current?.parentElement?.removeAttribute("data-swiping");
    if (swiped && dx > 0) goPrev();
    else if (swiped && dx < 0) goNext();
  }

  function showOnMap() {
    writeMapFromBook({ scope: stream.scope, search: effectiveSearch });
    router.push("/karte?from=book");
  }

  function resetFilters() {
    const next = {
      ...emptyBookStreamState(),
      scope: stream.scope,
      sort: stream.sort,
      language: stream.language,
    };
    setStream(next);
    session?.setStream(next);
    setEmptyStream(false);
    setError(null);
  }

  const excludedLeaf =
    current.kind === "species" && Boolean(current.data.profile.excluded);

  const streamFiltered = Boolean(
    stream.search.query.trim() ||
      Object.keys(stream.search.filters ?? {}).length > 0 ||
      stream.search.photoOnly ||
      stream.search.photoOpen ||
      stream.search.fruitLikely ||
      stream.search.mediaRefreshOnly ||
      stream.search.coreOnly ||
      stream.search.speciesIds?.length ||
      stream.bookmarkOnly ||
      stream.wishlistOnly,
  );

  const copy = bookCopy(stream.language);

  return (
    <BookReaderContext.Provider value={readerNav}>
      <div
        className={`${styles.reader} ${styles.leafReader}`}
        data-book-theme={theme}
        data-book-reader=""
        data-mango-book={
          current.kind === "species" &&
          current.data.species.id === MANGO_SPECIES_ID
            ? ""
            : undefined
        }
      >
        {(pending || awaitingId) && (
          <p className={styles.loadHint} role="status">
            {copy.loadingPage}
          </p>
        )}
        {filtersOpen && (
          <div
            className={styles.drawerScrim}
            onClick={() => setFiltersOpen(false)}
          >
            <aside
              className={styles.drawer}
              role="dialog"
              aria-modal="true"
              aria-label={copy.searchAndFilter}
              onClick={(event) => event.stopPropagation()}
            >
              <div className={styles.drawerHead}>
                <p className={styles.drawerTitle}>{copy.searchAndFilter}</p>
                <button
                  type="button"
                  className={styles.navBtn}
                  onClick={() => setFiltersOpen(false)}
                >
                  {copy.close}
                </button>
              </div>
              <p className={styles.drawerNote}>
                {fillBookCopy(copy.drawerNote, {
                  count: formatBookCount(fruitsCount ?? 5305, stream.language),
                })}
              </p>
              <FoodScopeToggle
                value={stream.scope}
                onChange={(scope: FoodScope) =>
                  setStream((prevState) => ({ ...prevState, scope }))
                }
                fruitsCount={fruitsCount}
                allCount={allCount}
                disabled={pending}
                language={stream.language}
              />
              <BookSortSelect
                value={stream.sort}
                language={stream.language}
                onChange={(sort) =>
                  setStream((prevState) => ({ ...prevState, sort }))
                }
              />
              <BookCatalogBar
                tone="book"
                sort={stream.sort}
                search={stream.search}
                language={stream.language}
                onSearchChange={(search) =>
                  setStream((prevState) => ({ ...prevState, search }))
                }
                onVernacularSelect={(hit) =>
                  setStream((prevState) => ({
                    ...prevState,
                    search: {
                      ...prevState.search,
                      query: hit.kind === "genus" ? hit.genus : hit.scientific_name,
                      speciesIds: hit.kind === "genus" ? undefined : [hit.species_id],
                      filters:
                        hit.kind === "genus"
                          ? { ...prevState.search.filters, genus: hit.genus }
                          : prevState.search.filters,
                    },
                  }))
                }
                bookmark={bookmark}
                wishlistIds={wishlistIds}
                bookmarkOnly={stream.bookmarkOnly}
                wishlistOnly={stream.wishlistOnly}
                onBookmarkOnly={(bookmarkOnly) =>
                  setStream((prevState) => ({ ...prevState, bookmarkOnly }))
                }
                onWishlistOnly={(wishlistOnly) =>
                  setStream((prevState) => ({ ...prevState, wishlistOnly }))
                }
                onShowOnMap={showOnMap}
                coverage={coverage}
              />
              <form className={styles.jumpForm} onSubmit={(e) => void onJump(e)}>
                <label className={styles.jumpLabel}>
                  {copy.page}
                  <input
                    className={styles.jumpInput}
                    inputMode="numeric"
                    value={jump}
                    onChange={(e) => setJump(e.target.value)}
                    aria-label={copy.pageNumber}
                  />
                </label>
                <button type="submit" className={styles.navBtn} disabled={pending}>
                  {copy.jump}
                </button>
              </form>
            </aside>
          </div>
        )}

        {error && <p className={styles.error}>{error}</p>}

        {mediaRefreshToast && (
          <div className={styles.excludeToast} role="status">
            <span>{mediaRefreshToast}</span>
          </div>
        )}

        {(streamFiltered || current.meta.pageNumber <= 0) && !emptyStream && !excludedLeaf ? (
          <div className={styles.filterBanner} role="status">
            <span>
              {streamFiltered ? copy.filterActive : copy.outsideFilter}
              {current.meta.pageCount > 0
                ? ` · ${formatBookCount(current.meta.pageCount, stream.language)}`
                : ""}
              {streamFiltered && current.meta.pageNumber <= 0
                ? ` · ${copy.outsideFilter}`
                : ""}
            </span>
            <button type="button" className={styles.navBtn} onClick={resetFilters}>
              {copy.showFullBook}
            </button>
          </div>
        ) : null}

        {jumpOpen && (
          <div
            className={styles.jumpScrim}
            onClick={() => setJumpOpen(false)}
          >
            <form
              className={styles.jumpPopover}
              role="dialog"
              aria-modal="true"
              aria-label={copy.pageNumber}
              onClick={(event) => event.stopPropagation()}
              onSubmit={(event) => void onJump(event)}
            >
              <label className={styles.jumpLabel}>
                {copy.page}
                <input
                  className={styles.jumpInput}
                  inputMode="numeric"
                  value={jump}
                  onChange={(event) => setJump(event.target.value)}
                  aria-label={copy.pageNumber}
                  autoFocus
                />
              </label>
              <button type="submit" className={styles.navBtn} disabled={pending}>
                {copy.jump}
              </button>
            </form>
          </div>
        )}

        {!emptyStream && (
          <>
            <button
              type="button"
              className={`${styles.edgeNav} ${styles.edgePrev}`}
              onClick={goPrev}
              disabled={
                !(speciesLeafActive() && sheet > 0) && !neighborId(-1) && !onLeaveToCover
              }
              aria-label={copy.prevPage}
            >
              ‹
            </button>
            <button
              type="button"
              className={`${styles.edgeNav} ${styles.edgeNext}`}
              onClick={goNext}
              disabled={
                !(speciesLeafActive() && sheet < leafPages - 1) && !neighborId(1)
              }
              aria-label={copy.nextPage}
            >
              ›
            </button>
          </>
        )}

        {emptyStream ? (
          <article className={styles.emptyLeaf}>
            <p className={styles.emptyKicker}>{copy.emptyKicker}</p>
            <h1 className={styles.emptyTitle}>{copy.emptyStream}</h1>
            <p className={styles.emptyText}>{copy.emptyText}</p>
            {coverage && hasSparseTraitFilter(stream.search) && (
              <p className={styles.emptyText}>
                {copy.photo} {formatBookCount(coverage.withPhoto, stream.language)}/
                {formatBookCount(coverage.total, stream.language)}
                {" · "}
                {copy.color} {formatBookCount(coverage.withColor, stream.language)}/
                {formatBookCount(coverage.total, stream.language)}
                {" · "}
                {copy.emptyCoverageHint}
              </p>
            )}
            <button type="button" className={styles.navBtn} onClick={resetFilters}>
              {copy.resetFilters}
            </button>
          </article>
        ) : (
          <div
            className={styles.stage}
            data-book-stage=""
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={resetSwipe}
          >
            <div
              ref={trackRef}
              className={styles.track}
              data-book-track=""
              data-spread="false"
            >
              {prev && (
                <div className={`${styles.slot} ${styles.slotSide}`} aria-hidden>
                  <BookLeafView
                    bundle={prev}
                    interactive={false}
                    sort={stream.sort}
                    filters={stream.search.filters}
                    language={stream.language}
                  />
                </div>
              )}
              <div className={styles.slot}>
                  <BookLeafView
                    bundle={current}
                    interactive
                    onPrev={goPrev}
                    onNext={goNext}
                    sort={stream.sort}
                    filters={stream.search.filters}
                    language={stream.language}
                    sheet={sheet}
                    onPageCount={onLeafPageCount}
                  />
              </div>
            </div>
          </div>
        )}
      </div>
    </BookReaderContext.Provider>
  );
}
