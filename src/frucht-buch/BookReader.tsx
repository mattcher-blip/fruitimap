"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type PointerEvent,
} from "react";
import { useRouter } from "next/navigation";
import { FoodScopeToggle } from "@/components/FoodScopeToggle";
import {
  fetchBookMeta,
  fetchBookPage,
  fetchScopeCounts,
  fetchSteckbrief,
} from "@/lib/catalog/client";
import { formatCount, type FoodScope } from "@/lib/catalog/scope";
import type { BookLeafMeta, TraitCoverage } from "@/lib/catalog/types";
import { hasSparseTraitFilter } from "@/lib/data-tiers";
import {
  emptySearchState,
  intersectSpeciesIds,
  type SearchState,
} from "@/lib/filters";
import type { SpeciesSteckbrief } from "@/lib/species";
import { listWishlist } from "@/lib/wishlist";
import { ArtSteckbrief } from "./ArtSteckbrief";
import { BookCatalogBar } from "./BookCatalogBar";
import { BookReaderContext } from "./BookReaderContext";
import { BookSortSelect } from "./BookSortSelect";
import {
  applyBookTheme,
  emptyBookStreamState,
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

type LeafBundle = {
  data: SpeciesSteckbrief;
  meta: BookLeafMeta;
};

type BookReaderProps = {
  initialData: SpeciesSteckbrief;
  initialMeta: BookLeafMeta;
};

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

export function BookReader({ initialData, initialMeta }: BookReaderProps) {
  const router = useRouter();
  const cache = useRef(new Map<string, LeafBundle>());
  const startX = useRef<number | null>(null);
  const startY = useRef<number | null>(null);
  const axisLock = useRef<"x" | "y" | null>(null);
  const dragXRef = useRef(0);
  const ssrSpeciesId = useRef(initialData.species.id);
  const currentIdRef = useRef(initialData.species.id);
  const streamRef = useRef<BookStreamState>(emptyBookStreamState());
  const streamReadyRef = useRef(false);
  const effectiveSearchRef = useRef<SearchState>(emptySearchState());
  const showLeafRef = useRef<(speciesId: string) => Promise<void>>(async () => undefined);
  const [current, setCurrent] = useState<LeafBundle>({
    data: initialData,
    meta: initialMeta,
  });
  const [prev, setPrev] = useState<LeafBundle | null>(null);
  const [next, setNext] = useState<LeafBundle | null>(null);
  const [jump, setJump] = useState(String(initialMeta.pageNumber));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragX, setDragX] = useState(0);
  const [stream, setStream] = useState<BookStreamState>(emptyBookStreamState());
  const [streamReady, setStreamReady] = useState(false);
  const [coverage, setCoverage] = useState<TraitCoverage | null>(null);
  const [bookmark, setBookmark] = useState<BookBookmark | null>(null);
  const [wishlistIds, setWishlistIds] = useState<string[]>([]);
  const [fruitsCount, setFruitsCount] = useState<number | null>(null);
  const [allCount, setAllCount] = useState<number | null>(null);
  const [emptyStream, setEmptyStream] = useState(false);
  const [theme, setTheme] = useState<BookTheme>("light");
  const [filtersOpen, setFiltersOpen] = useState(false);

  const remember = useCallback((bundle: LeafBundle) => {
    cache.current.set(bundle.data.species.id, bundle);
  }, []);

  const loadLeaf = useCallback(
    async (speciesId: string): Promise<LeafBundle> => {
      const hit = cache.current.get(speciesId);
      const streamState = streamRef.current;
      const search = effectiveSearchRef.current;
      if (hit && streamReadyRef.current) {
        const meta = await fetchBookMeta({
          speciesId,
          scope: streamState.scope,
          search,
          sort: streamState.sort,
          language: streamState.language,
        });
        const bundle = { data: hit.data, meta };
        remember(bundle);
        return bundle;
      }
      const [result, meta] = await Promise.all([
        hit ? Promise.resolve({ data: hit.data, meta: hit.meta }) : fetchSteckbrief(speciesId),
        streamReadyRef.current
          ? fetchBookMeta({
              speciesId,
              scope: streamState.scope,
              search,
              sort: streamState.sort,
              language: streamState.language,
            })
          : Promise.resolve(null),
      ]);
      const bundle = {
        data: result.data,
        meta: meta ?? result.meta,
      };
      remember(bundle);
      return bundle;
    },
    [remember],
  );

  const showLeaf = useCallback(
    async (speciesId: string) => {
      setPending(true);
      setError(null);
      try {
        if (speciesId === current.data.species.id) {
          setDragX(0);
          return;
        }
        const bundle = await loadLeaf(speciesId);
        setCurrent(bundle);
        setJump(String(Math.max(bundle.meta.pageNumber, 1)));
        setEmptyStream(false);
        window.history.replaceState(null, "", `/frucht-buch/${speciesId}`);
        writeLastPage({
          speciesId,
          scientificName: bundle.data.species.scientific_name,
          pageNumber: bundle.meta.pageNumber || 1,
        });
      } catch (err) {
        setError(err instanceof Error ? err.message : "Seite konnte nicht geladen werden");
      } finally {
        setPending(false);
        setDragX(0);
      }
    },
    [current.data.species.id, loadLeaf],
  );

  useEffect(() => {
    currentIdRef.current = current.data.species.id;
    showLeafRef.current = showLeaf;
  }, [current.data.species.id, showLeaf]);

  const readerNav = useMemo(
    () => ({
      jumpToSpecies: (speciesId: string) => {
        void showLeaf(speciesId);
      },
    }),
    [showLeaf],
  );

  useEffect(() => {
    remember({ data: initialData, meta: initialMeta });
    writeLastPage({
      speciesId: initialData.species.id,
      scientificName: initialData.species.scientific_name,
      pageNumber: initialMeta.pageNumber,
    });
  }, [initialData, initialMeta, remember]);

  useEffect(() => {
    if (ssrSpeciesId.current === initialData.species.id) return;
    ssrSpeciesId.current = initialData.species.id;
    const bundle = { data: initialData, meta: initialMeta };
    remember(bundle);
    setCurrent(bundle);
    setJump(String(initialMeta.pageNumber));
  }, [initialData, initialMeta, remember]);

  useEffect(() => {
    setBookmark(readBookmark());
    setStream(readBookStreamState());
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
    const stopTheme = subscribeBookTheme((next) => {
      setTheme(next);
      applyBookTheme(next);
    });
    const stopFilters = subscribeBookFilters(() => setFiltersOpen((open) => !open));
    return () => {
      stopTheme();
      stopFilters();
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
    if (!streamReady) return;
    writeBookStreamState(stream);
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
          if (meta.pageNumber <= 0) {
            const first = await fetchBookPage(1, stream.scope !== "all", {
              scope: stream.scope,
              search: effectiveSearch,
              sort: stream.sort,
              language: stream.language,
            });
            if (cancelled) return;
            await showLeafRef.current(first.speciesId);
            return;
          }
          setCurrent((prevLeaf) => ({ ...prevLeaf, meta }));
          setJump(String(meta.pageNumber));
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          setError(err instanceof Error ? err.message : "Buchstrom konnte nicht geladen werden");
        });
    }, 220);
    return () => {
      cancelled = true;
      window.clearTimeout(handle);
    };
  }, [streamReady, stream, effectiveSearch]);

  useEffect(() => {
    let cancelled = false;
    async function prefetch() {
      const prevId = current.meta.prevId;
      const nextId = current.meta.nextId;
      const [prevLeaf, nextLeaf] = await Promise.all([
        prevId ? loadLeaf(prevId).catch(() => null) : Promise.resolve(null),
        nextId ? loadLeaf(nextId).catch(() => null) : Promise.resolve(null),
      ]);
      if (cancelled) return;
      setPrev(prevLeaf);
      setNext(nextLeaf);
      const keep = new Set(
        [current.data.species.id, prevId, nextId].filter(Boolean) as string[],
      );
      for (const key of cache.current.keys()) {
        if (!keep.has(key)) cache.current.delete(key);
      }
    }
    if (!emptyStream) void prefetch();
    return () => {
      cancelled = true;
    };
  }, [current, loadLeaf, emptyStream]);

  useEffect(() => {
    const onPop = () => {
      const id = window.location.pathname.split("/").pop();
      if (id && id !== current.data.species.id) void showLeaf(id);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [current.data.species.id, showLeaf]);

  function goPrev() {
    if (current.meta.prevId) void showLeaf(current.meta.prevId);
  }

  function goNext() {
    if (emptyStream && current.meta.nextId) {
      void showLeaf(current.meta.nextId);
      return;
    }
    if (current.meta.nextId) void showLeaf(current.meta.nextId);
  }

  async function onJump(event: FormEvent) {
    event.preventDefault();
    const page = Number(jump);
    if (!Number.isFinite(page)) return;
    setPending(true);
    setError(null);
    try {
      const ref = await fetchBookPage(page, stream.scope !== "all", {
        scope: stream.scope,
        search: effectiveSearch,
        sort: stream.sort,
        language: stream.language,
      });
      await showLeaf(ref.speciesId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Seitensprung fehlgeschlagen");
      setPending(false);
    }
  }

  function resetSwipe() {
    startX.current = null;
    startY.current = null;
    axisLock.current = null;
    dragXRef.current = 0;
    setDragX(0);
  }

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    const target = event.target as HTMLElement;
    if (target.closest("input, textarea, button, a, summary, select")) return;
    startX.current = event.clientX;
    startY.current = event.clientY;
    axisLock.current = null;
    dragXRef.current = 0;
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    if (startX.current == null || startY.current == null) return;
    const dx = event.clientX - startX.current;
    const dy = event.clientY - startY.current;
    if (!axisLock.current) {
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
      axisLock.current = Math.abs(dx) > Math.abs(dy) * 1.15 ? "x" : "y";
      if (axisLock.current === "x") {
        event.currentTarget.setPointerCapture(event.pointerId);
      }
    }
    if (axisLock.current !== "x") return;
    event.preventDefault();
    dragXRef.current = dx;
    setDragX(dx);
  }

  function onPointerUp() {
    if (startX.current == null) return;
    const dx = dragXRef.current;
    const swiped = axisLock.current === "x";
    startX.current = null;
    startY.current = null;
    axisLock.current = null;
    dragXRef.current = 0;
    if (swiped && dx > 56) goPrev();
    else if (swiped && dx < -56) goNext();
    else setDragX(0);
  }

  function showOnMap() {
    writeMapFromBook({ scope: stream.scope, search: effectiveSearch });
    router.push("/karte?from=book");
  }

  function resetFilters() {
    setStream({
      ...emptyBookStreamState(),
      scope: stream.scope,
      sort: stream.sort,
      language: stream.language,
    });
  }

  return (
    <BookReaderContext.Provider value={readerNav}>
      <div className={styles.reader} data-book-theme={theme}>
        {filtersOpen && (
          <div
            className={styles.drawerScrim}
            onClick={() => setFiltersOpen(false)}
          >
            <aside
              className={styles.drawer}
              role="dialog"
              aria-modal="true"
              aria-label="Suche und Filter"
              onClick={(event) => event.stopPropagation()}
            >
              <div className={styles.drawerHead}>
                <p className={styles.drawerTitle}>Suche und Filter</p>
                <button
                  type="button"
                  className={styles.navBtn}
                  onClick={() => setFiltersOpen(false)}
                >
                  Schließen
                </button>
              </div>
              <FoodScopeToggle
                value={stream.scope}
                onChange={(scope: FoodScope) =>
                  setStream((prevState) => ({ ...prevState, scope }))
                }
                fruitsCount={fruitsCount}
                allCount={allCount}
                disabled={pending}
              />
              <BookSortSelect
                value={stream.sort}
                onChange={(sort) =>
                  setStream((prevState) => ({ ...prevState, sort }))
                }
              />
              <BookCatalogBar
                tone="book"
                sort={stream.sort}
                search={stream.search}
                onSearchChange={(search) =>
                  setStream((prevState) => ({ ...prevState, search }))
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
                  Seite
                  <input
                    className={styles.jumpInput}
                    inputMode="numeric"
                    value={jump}
                    onChange={(e) => setJump(e.target.value)}
                    aria-label="Seitenzahl"
                  />
                </label>
                <button type="submit" className={styles.navBtn} disabled={pending}>
                  Springen
                </button>
              </form>
            </aside>
          </div>
        )}

        {error && <p className={styles.error}>{error}</p>}

        {!emptyStream && (
          <>
            <button
              type="button"
              className={`${styles.edgeNav} ${styles.edgePrev}`}
              onClick={goPrev}
              disabled={!current.meta.prevId || pending}
              aria-label="Vorige Seite"
            >
              ‹
            </button>
            <button
              type="button"
              className={`${styles.edgeNav} ${styles.edgeNext}`}
              onClick={goNext}
              disabled={!current.meta.nextId || pending}
              aria-label="Nächste Seite"
            >
              ›
            </button>
          </>
        )}

        {emptyStream ? (
          <article className={styles.emptyLeaf}>
            <p className={styles.emptyKicker}>Filter ohne Treffer</p>
            <h1 className={styles.emptyTitle}>Keine Seite in diesem Strom</h1>
            <p className={styles.emptyText}>
              Die aktuelle Suche liefert keine Art. Unvollständige Tier-2-Merkmale
              bleiben im resilienten Modus sichtbar; hier fehlen jedoch passende
              Namen, Taxonomie oder Merklisten.
            </p>
            {coverage && hasSparseTraitFilter(stream.search) && (
              <p className={styles.emptyText}>
                Foto {formatCount(coverage.withPhoto)}/{formatCount(coverage.total)}
                {" · "}
                Farbe {formatCount(coverage.withColor)}/{formatCount(coverage.total)}
                {" · "}fehlende Tags sind gekennzeichnet, nicht als Sackgasse gewertet.
              </p>
            )}
            <button type="button" className={styles.navBtn} onClick={resetFilters}>
              Filter zurücksetzen
            </button>
          </article>
        ) : (
          <div
            className={styles.stage}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={resetSwipe}
          >
            <div
              className={styles.track}
              style={{ transform: `translateX(${dragX}px)` }}
            >
              {prev && (
                <div className={`${styles.slot} ${styles.slotSide}`} aria-hidden>
                  <ArtSteckbrief
                    data={prev.data}
                    meta={prev.meta}
                    interactive={false}
                    sort={stream.sort}
                    filters={stream.search.filters}
                  />
                </div>
              )}
              <div className={styles.slot}>
                <ArtSteckbrief
                  data={current.data}
                  meta={current.meta}
                  onPrev={goPrev}
                  onNext={goNext}
                  sort={stream.sort}
                  filters={stream.search.filters}
                />
              </div>
              {next && (
                <div className={`${styles.slot} ${styles.slotSide}`} aria-hidden>
                  <ArtSteckbrief
                    data={next.data}
                    meta={next.meta}
                    interactive={false}
                    sort={stream.sort}
                    filters={stream.search.filters}
                  />
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </BookReaderContext.Provider>
  );
}
