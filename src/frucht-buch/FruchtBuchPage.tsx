"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { FoodScopeToggle } from "@/components/FoodScopeToggle";
import { ProHint } from "@/components/ProHint";
import moduleStyles from "@/components/ModulePage.module.css";
import { fetchBookPage, fetchCatalogSearch, fetchScopeCounts } from "@/lib/catalog/client";
import { type FoodScope } from "@/lib/catalog/scope";
import { bookCopy, formatBookCount } from "@/lib/book-copy";
import { DEFAULT_BOOK_SORT } from "@/lib/book-sort";
import { withBookLanguage } from "@/lib/book-pages";
import type { CatalogSearchResult, SpeciesListItem, TraitCoverage } from "@/lib/catalog/types";
import { hasSparseTraitFilter } from "@/lib/data-tiers";
import { emptySearchState, intersectSpeciesIds, type SearchState } from "@/lib/filters";
import { listWishlist } from "@/lib/wishlist";
import { readAppLocale, subscribeAppLocale } from "@/lib/app-locale";
import { SpeciesCard } from "./SpeciesCard";
import { BookCover } from "./BookCover";
import { BookFrontMatter } from "./BookFrontMatter";
import { BookCatalogBar } from "./BookCatalogBar";
import { BookSortSelect } from "./BookSortSelect";
import {
  readBookmark,
  readBookStreamState,
  readLastPage,
  writeBookStreamState,
  writeMapFromBook,
  type BookBookmark,
  type BookLastPage,
  type BookStreamState,
  type BookView,
  type FrontPage,
} from "./book-storage";
import styles from "./frucht-buch.module.css";
import bookStyles from "./book.module.css";

const PAGE_SIZE = 24;

export function FruchtBuchPage() {
  const router = useRouter();
  const params = useSearchParams();
  const [search, setSearch] = useState<SearchState>(emptySearchState());
  const [scope, setScope] = useState<FoodScope>("fruits");
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<SpeciesListItem[]>([]);
  const [total, setTotal] = useState(0);
  const [source, setSource] = useState<"supabase" | "demo">("demo");
  const [fruitsCount, setFruitsCount] = useState<number | null>(null);
  const [allCount, setAllCount] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [bookView, setBookView] = useState<BookView>("cover");
  const [frontPage, setFrontPage] = useState<FrontPage>("widmung");
  const [bookmark, setBookmark] = useState<BookBookmark | null>(null);
  const [lastPage, setLastPage] = useState<BookLastPage | null>(null);
  const [wishlistIds, setWishlistIds] = useState<string[]>([]);
  const [bookmarkOnly, setBookmarkOnly] = useState(false);
  const [wishlistOnly, setWishlistOnly] = useState(false);
  const [coverage, setCoverage] = useState<TraitCoverage | null>(null);
  const [samplePending, setSamplePending] = useState(false);
  const [streamHydrated, setStreamHydrated] = useState(false);
  const [sort, setSort] = useState<BookStreamState["sort"]>(DEFAULT_BOOK_SORT);
  const [language, setLanguage] = useState("de");
  const prefetchRef = useRef<{
    key: string;
    page: number;
    result: CatalogSearchResult;
  } | null>(null);
  const loadSeqRef = useRef(0);

  const loadCounts = useCallback(() => {
    fetchScopeCounts()
      .then((c) => {
        setFruitsCount(c.fruits);
        setAllCount(c.all);
      })
      .catch(() => {
        /* Demo-Fallback im Toggle-Label */
      });
  }, []);

  const catalogKey = useCallback(
    (nextSearch: SearchState, nextScope: FoodScope, nextLanguage: string) =>
      JSON.stringify({ search: nextSearch, scope: nextScope, language: nextLanguage }),
    [],
  );

  const applyCatalogPage = useCallback((result: CatalogSearchResult) => {
    setItems(result.items);
    setTotal(result.total);
    setSource(result.source);
    setPage(result.page);
    setCoverage(result.coverage ?? null);
  }, []);

  const prefetchCatalogPage = useCallback(
    (
      nextSearch: SearchState,
      nextScope: FoodScope,
      nextLanguage: string,
      nextPage: number,
      totalHint: number,
    ) => {
      const pageCount = Math.max(1, Math.ceil(totalHint / PAGE_SIZE));
      if (nextPage < 1 || nextPage > pageCount) return;
      const key = catalogKey(nextSearch, nextScope, nextLanguage);
      if (prefetchRef.current?.key === key && prefetchRef.current.page === nextPage) {
        return;
      }
      void fetchCatalogSearch({
        scope: nextScope,
        search: nextSearch,
        page: nextPage,
        pageSize: PAGE_SIZE,
        language: nextLanguage,
      })
        .then((result) => {
          prefetchRef.current = { key, page: result.page, result };
        })
        .catch(() => undefined);
    },
    [catalogKey],
  );

  const loadPage = useCallback(
    (
      nextSearch: SearchState,
      nextScope: FoodScope,
      nextPage: number,
      nextLanguage = language,
    ) => {
      const seq = ++loadSeqRef.current;
      startTransition(async () => {
        setError(null);
        const key = catalogKey(nextSearch, nextScope, nextLanguage);
        const cached = prefetchRef.current;
        if (cached && cached.key === key && cached.page === nextPage) {
          if (seq !== loadSeqRef.current) return;
          applyCatalogPage(cached.result);
          prefetchCatalogPage(
            nextSearch,
            nextScope,
            nextLanguage,
            nextPage + 1,
            cached.result.total,
          );
          return;
        }
        try {
          const result = await fetchCatalogSearch({
            scope: nextScope,
            search: nextSearch,
            page: nextPage,
            pageSize: PAGE_SIZE,
            language: nextLanguage,
          });
          if (seq !== loadSeqRef.current) return;
          applyCatalogPage(result);
          prefetchCatalogPage(
            nextSearch,
            nextScope,
            nextLanguage,
            result.page + 1,
            result.total,
          );
        } catch (err) {
          if (seq !== loadSeqRef.current) return;
          setError(err instanceof Error ? err.message : "Laden fehlgeschlagen");
          setItems([]);
          setTotal(0);
        }
      });
    },
    [applyCatalogPage, catalogKey, language, prefetchCatalogPage],
  );

  useEffect(() => {
    setBookmark(readBookmark());
    setLastPage(readLastPage());
    const stored = readBookStreamState();
    setSearch(stored.search);
    setScope(stored.scope);
    setBookmarkOnly(stored.bookmarkOnly);
    setWishlistOnly(stored.wishlistOnly);
    setSort(stored.sort);
    setLanguage(readAppLocale());
    setStreamHydrated(true);
    listWishlist()
      .then((rows) => {
        setWishlistIds([...new Set(rows.map((row) => row.species_id))]);
      })
      .catch(() => setWishlistIds([]));
  }, []);

  useEffect(() => subscribeAppLocale(setLanguage), []);

  useEffect(() => {
    loadCounts();
  }, [loadCounts]);

  useEffect(() => {
    if (params.get("inhalt") === "1") {
      setBookView("catalog");
    }
  }, [params]);

  function setView(next: BookView) {
    setBookView(next);
  }

  const effectiveSearch = useMemo((): SearchState => {
    let speciesIds: string[] | undefined;
    if (bookmarkOnly && bookmark) {
      speciesIds = [bookmark.speciesId];
    }
    if (wishlistOnly) {
      speciesIds = intersectSpeciesIds(speciesIds, wishlistIds);
    }
    return speciesIds ? { ...search, speciesIds } : search;
  }, [search, bookmarkOnly, wishlistOnly, bookmark, wishlistIds]);

  useEffect(() => {
    if (!streamHydrated) return;
    writeBookStreamState({
      scope,
      search,
      bookmarkOnly,
      wishlistOnly,
      sort,
      language,
    });
  }, [scope, search, bookmarkOnly, wishlistOnly, sort, language, streamHydrated]);

  useEffect(() => {
    if (bookView !== "catalog") return;
    const handle = window.setTimeout(() => {
      loadPage(effectiveSearch, scope, 1, language);
    }, 220);
    return () => window.clearTimeout(handle);
  }, [effectiveSearch, scope, loadPage, bookView, language]);

  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));

  function showOnMap() {
    writeMapFromBook({ scope, search: effectiveSearch });
    router.push("/karte?from=book");
  }

  async function openBookStream() {
    setSamplePending(true);
    try {
      const stored = readBookStreamState();
      const result = await fetchBookPage(1, stored.scope !== "all", {
        scope: stored.scope,
        search: stored.search,
        sort: stored.sort,
        language: stored.language,
      });
      if (result.speciesId) {
        router.push(`/frucht-buch/${result.speciesId}`);
        return;
      }
      setView("catalog");
    } catch {
      setView("catalog");
    } finally {
      setSamplePending(false);
    }
  }

  async function openAbiuSample() {
    setSamplePending(true);
    writeBookStreamState({
      scope: "fruits",
      search: emptySearchState(),
      bookmarkOnly: false,
      wishlistOnly: false,
      sort,
      language,
    });
    try {
      const result = await fetchCatalogSearch({
        scope: "fruits",
        search: { ...emptySearchState(), query: "Pouteria caimito" },
        page: 1,
        pageSize: 8,
        language,
      });
      const hit =
        result.items.find((item) => item.scientificName === "Pouteria caimito") ??
        result.items[0];
      if (hit) {
        router.push(`/frucht-buch/${hit.id}`);
        return;
      }
      setView("catalog");
    } catch {
      setView("catalog");
    } finally {
      setSamplePending(false);
    }
  }

  if (bookView === "cover") {
    return (
      <main>
        <BookCover
          speciesCount={fruitsCount}
          samplePending={samplePending}
          language={language}
          onOpen={() => {
            setFrontPage("widmung");
            setView("front");
          }}
          onSearch={() => {
            void openBookStream();
          }}
          onOpenSample={() => void openAbiuSample()}
        />
      </main>
    );
  }

  if (bookView === "front") {
    return (
      <main>
        <BookFrontMatter
          page={frontPage}
          onPageChange={setFrontPage}
          bookmark={bookmark}
          lastPage={lastPage}
          speciesCount={fruitsCount}
          samplePending={samplePending}
          sort={sort}
          language={language}
          onSortChange={setSort}
          onOpenCatalog={() => {
            void openBookStream();
          }}
          onOpenSample={() => void openAbiuSample()}
          onCloseCover={() => setView("cover")}
        />
      </main>
    );
  }

  const copy = bookCopy(language);

  return (
    <main className={moduleStyles.page}>
      <div className={bookStyles.catalogBar}>
        <button
          type="button"
          className={bookStyles.catalogBack}
          onClick={() => {
            setFrontPage("sprung");
            setView("front");
          }}
        >
          {copy.toFrontMatter}
        </button>
      </div>
      <header className={moduleStyles.intro}>
        <h1 className={moduleStyles.title}>{copy.catalogTitle}</h1>
        <p className={moduleStyles.lead}>{copy.catalogLead}</p>
      </header>

      <nav className={moduleStyles.subnav} aria-label={copy.bookAreas}>
        <Link
          href={withBookLanguage("/frucht-buch?inhalt=1", language)}
          className={`${moduleStyles.sublink} ${moduleStyles.sublinkActive}`}
        >
          {copy.speciesNav}
        </Link>
        <Link
          href={withBookLanguage("/frucht-buch/notizblock", language)}
          className={moduleStyles.sublink}
        >
          {copy.notebook}
        </Link>
        <Link
          href={withBookLanguage("/frucht-buch/wunschliste", language)}
          className={moduleStyles.sublink}
        >
          {copy.wishlistPage}
        </Link>
      </nav>

      <div className={styles.scopeRow}>
        <FoodScopeToggle
          value={scope}
          onChange={(next) => {
            setScope(next);
            setPage(1);
          }}
          fruitsCount={fruitsCount}
          allCount={allCount}
          disabled={pending}
          language={language}
        />
        <p className={styles.sourceNote}>
          {source === "supabase" ? copy.sourceLive : copy.sourceDemo}
          {pending ? ` · ${copy.loading}` : ""}
        </p>
      </div>

      <div className={styles.catalogStack}>
        <BookSortSelect
          value={sort}
          onChange={setSort}
          id="book-catalog-sort"
          language={language}
        />
        <BookCatalogBar
          sort={sort}
          search={search}
          language={language}
          onSearchChange={(next) => {
            setSearch(next);
            setPage(1);
          }}
          onVernacularSelect={(hit) => {
            setSearch({
              ...search,
              query: hit.kind === "genus" ? hit.genus : hit.scientific_name,
              speciesIds: hit.kind === "genus" ? undefined : [hit.species_id],
              filters:
                hit.kind === "genus"
                  ? { ...search.filters, genus: hit.genus }
                  : search.filters,
            });
            setPage(1);
          }}
          bookmark={bookmark}
          wishlistIds={wishlistIds}
          bookmarkOnly={bookmarkOnly}
          wishlistOnly={wishlistOnly}
          onBookmarkOnly={setBookmarkOnly}
          onWishlistOnly={setWishlistOnly}
          onShowOnMap={showOnMap}
          coverage={coverage}
        />

        <section className={styles.results}>
          <div className={styles.resultsHead}>
            <h2 className={moduleStyles.sectionTitle}>
              {copy.hits} ({formatBookCount(total, language)})
            </h2>
            <ProHint compact feature="Gespeicherte Filtersätze" />
          </div>

          {coverage && (
            <p className={styles.coverageNote}>
              {formatBookCount(coverage.needsReview, language)} / {formatBookCount(coverage.total, language)} · {copy.reviewNeeded}
              {coverage.tier1 > 0
                ? ` · ${formatBookCount(coverage.tier1, language)} ${copy.tier1}`
                : ""}
              {coverage.withColor === 0 ? ` · ${copy.missingTraitLabels.color}` : ""}
              {coverage.withPhoto === 0 ? ` · ${copy.missingTraitLabels.photo}` : ""}
              {hasSparseTraitFilter(search) && search.traitMode !== "strict"
                ? ` ${copy.coverageResilient}`
                : ""}
            </p>
          )}

          {error && <p className={moduleStyles.muted}>{error}</p>}

          <div className={styles.grid}>
            {items.map((item) => (
              <SpeciesCard
                key={item.id}
                id={item.id}
                scientificName={item.scientificName}
                family={item.family}
                genus={item.genus}
                vernacularName={item.vernacularName ?? undefined}
                dataTier={item.dataTier}
                reviewStatus={item.reviewStatus}
                missingTraits={item.missingTraits}
                matchKind={item.matchKind}
                photoUrl={item.photoUrl}
                photoFullUrl={item.photoFullUrl}
                photoLicense={item.photoLicense}
                photoAttribution={item.photoAttribution}
                photoNeedsReview={item.photoNeedsReview}
                groupColorHex={item.groupColorHex}
                isBookmarkedDogEar={item.isBookmarkedDogEar}
                tastes={item.tastes}
                freshRating={item.freshRating}
                processedRating={item.processedRating}
              />
            ))}
            {!pending && items.length === 0 && (
              <p className={moduleStyles.muted}>
                {search.traitMode === "strict" && hasSparseTraitFilter(search)
                  ? copy.noStrictHits
                  : copy.noFilterHits}
              </p>
            )}
          </div>

          {total > PAGE_SIZE && (
            <div className={styles.pager}>
              <button
                type="button"
                className={styles.pagerBtn}
                disabled={pending || page <= 1}
                onClick={() => loadPage(effectiveSearch, scope, page - 1, language)}
              >
                {copy.back}
              </button>
              <span className={styles.pagerMeta}>
                {copy.page} {page} / {pageCount}
              </span>
              <button
                type="button"
                className={styles.pagerBtn}
                disabled={pending || page >= pageCount}
                onClick={() => loadPage(effectiveSearch, scope, page + 1, language)}
              >
                {copy.next}
              </button>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
