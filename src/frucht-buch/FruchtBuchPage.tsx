"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import { FoodScopeToggle } from "@/components/FoodScopeToggle";
import { ProHint } from "@/components/ProHint";
import moduleStyles from "@/components/ModulePage.module.css";
import { fetchBookPage, fetchCatalogSearch, fetchScopeCounts } from "@/lib/catalog/client";
import { formatCount, type FoodScope } from "@/lib/catalog/scope";
import type { SpeciesListItem, TraitCoverage } from "@/lib/catalog/types";
import { hasSparseTraitFilter } from "@/lib/data-tiers";
import { emptySearchState, intersectSpeciesIds, type SearchState } from "@/lib/filters";
import { listWishlist } from "@/lib/wishlist";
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
  const [sort, setSort] = useState<BookStreamState["sort"]>("curated");
  const [language, setLanguage] = useState("de");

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

  const loadPage = useCallback(
    (nextSearch: SearchState, nextScope: FoodScope, nextPage: number) => {
      startTransition(async () => {
        setError(null);
        try {
          const result = await fetchCatalogSearch({
            scope: nextScope,
            search: nextSearch,
            page: nextPage,
            pageSize: PAGE_SIZE,
          });
          setItems(result.items);
          setTotal(result.total);
          setSource(result.source);
          setPage(result.page);
          setCoverage(result.coverage ?? null);
        } catch (err) {
          setError(err instanceof Error ? err.message : "Laden fehlgeschlagen");
          setItems([]);
          setTotal(0);
        }
      });
    },
    [],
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
    setLanguage(stored.language);
    setStreamHydrated(true);
    listWishlist()
      .then((rows) => {
        setWishlistIds([...new Set(rows.map((row) => row.species_id))]);
      })
      .catch(() => setWishlistIds([]));
  }, []);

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
      loadPage(effectiveSearch, scope, 1);
    }, 220);
    return () => window.clearTimeout(handle);
  }, [effectiveSearch, scope, loadPage, bookView]);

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
          Zum Vorspann
        </button>
      </div>
      <header className={moduleStyles.intro}>
        <h1 className={moduleStyles.title}>Frucht-Buch</h1>
        <p className={moduleStyles.lead}>
          Live-Katalog aus Supabase — standardmäßig essbare Früchte, mit Umschalter für alle
          Nahrungspflanzen.
        </p>
      </header>

      <nav className={moduleStyles.subnav} aria-label="Frucht-Buch Bereiche">
        <Link href="/frucht-buch" className={`${moduleStyles.sublink} ${moduleStyles.sublinkActive}`}>
          Arten
        </Link>
        <Link href="/frucht-buch/notizblock" className={moduleStyles.sublink}>
          Notizblock
        </Link>
        <Link href="/frucht-buch/wunschliste" className={moduleStyles.sublink}>
          Wunschliste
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
        />
        <p className={styles.sourceNote}>
          Quelle: {source === "supabase" ? "Supabase Live" : "Demo-Fallback"}
          {pending ? " · lädt …" : ""}
        </p>
      </div>

      <div className={styles.catalogStack}>
        <BookSortSelect value={sort} onChange={setSort} id="book-catalog-sort" />
        <BookCatalogBar
          sort={sort}
          search={search}
          onSearchChange={(next) => {
            setSearch(next);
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
              Treffer ({formatCount(total)})
            </h2>
            <ProHint compact feature="Gespeicherte Filtersätze" />
          </div>

          {coverage && (
            <p className={styles.coverageNote}>
              {formatCount(coverage.needsReview)} von {formatCount(coverage.total)} Arten
              warten auf Review
              {coverage.tier1 > 0
                ? ` · ${formatCount(coverage.tier1)} Top-Arten (Tier 1)`
                : ""}
              {coverage.withColor === 0
                ? " · Für keine Art ist bisher eine Farbe hinterlegt."
                : ""}
              {coverage.withPhoto === 0
                ? " · Für keine Art ist bisher ein Foto hinterlegt."
                : ""}
              {hasSparseTraitFilter(search) && search.traitMode !== "strict"
                ? " Ungeprüfte Treffer bleiben sichtbar."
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
                summary={item.description ?? item.distribution ?? undefined}
                dataTier={item.dataTier}
                reviewStatus={item.reviewStatus}
                missingTraits={item.missingTraits}
                matchKind={item.matchKind}
                photoUrl={item.photoUrl}
                photoLicense={item.photoLicense}
                photoAttribution={item.photoAttribution}
                photoNeedsReview={item.photoNeedsReview}
              />
            ))}
            {!pending && items.length === 0 && (
              <p className={moduleStyles.muted}>
                {search.traitMode === "strict" && hasSparseTraitFilter(search)
                  ? "Keine geprüften Treffer für diese Merkmal-Filter. Ungeprüfte Arten können über „Ungeprüfte Merkmale zeigen“ eingeblendet werden."
                  : "Keine Arten für diese Filter."}
              </p>
            )}
          </div>

          {total > PAGE_SIZE && (
            <div className={styles.pager}>
              <button
                type="button"
                className={styles.pagerBtn}
                disabled={pending || page <= 1}
                onClick={() => loadPage(effectiveSearch, scope, page - 1)}
              >
                Zurück
              </button>
              <span className={styles.pagerMeta}>
                Seite {page} / {pageCount}
              </span>
              <button
                type="button"
                className={styles.pagerBtn}
                disabled={pending || page >= pageCount}
                onClick={() => loadPage(effectiveSearch, scope, page + 1)}
              >
                Weiter
              </button>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
