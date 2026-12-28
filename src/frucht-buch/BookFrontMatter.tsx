"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { fetchBookPage } from "@/lib/catalog/client";
import { bookCopy, fillBookCopy, formatBookCount } from "@/lib/book-copy";
import { emptySearchState, type SearchState } from "@/lib/filters";
import type { FoodScope } from "@/lib/catalog/scope";
import type { BookBookmark, BookLastPage, FrontPage } from "./book-storage";
import { BookSortSelect } from "./BookSortSelect";
import type { BookSortMode } from "@/lib/book-sort";
import { bookPageHref } from "@/lib/book-pages";
import styles from "./book.module.css";

const FRONT_PAGES: FrontPage[] = ["widmung", "einleitung", "sprung"];

type BookFrontMatterProps = {
  page: FrontPage;
  onPageChange: (page: FrontPage) => void;
  bookmark: BookBookmark | null;
  lastPage: BookLastPage | null;
  speciesCount?: number | null;
  onOpenCatalog: () => void;
  onOpenSample: () => void;
  onCloseCover: () => void;
  samplePending?: boolean;
  sort: BookSortMode;
  language?: string;
  onSortChange: (sort: BookSortMode) => void;
  scope?: FoodScope;
  search?: SearchState;
  onJumpToPage?: (pageNumber: number) => void;
  onJumpToSpecies?: (speciesId: string) => void;
};

export function BookFrontMatter({
  page,
  onPageChange,
  bookmark,
  lastPage,
  speciesCount,
  onOpenCatalog,
  onOpenSample,
  onCloseCover,
  samplePending,
  sort,
  language = "de",
  onSortChange,
  scope = "fruits",
  search,
  onJumpToPage,
  onJumpToSpecies,
}: BookFrontMatterProps) {
  const copy = bookCopy(language);
  const pageLabels: Record<FrontPage, string> = {
    widmung: copy.dedication,
    einleitung: copy.introduction,
    sprung: copy.continueReading,
  };
  const streamSearch = search ?? emptySearchState();
  const router = useRouter();
  const [jumping, setJumping] = useState(false);
  const [pageCount, setPageCount] = useState<number | null>(
    speciesCount && speciesCount > 0 ? speciesCount : null,
  );
  const [lastSpecies, setLastSpecies] = useState<string | null>(null);
  const index = FRONT_PAGES.indexOf(page);
  const totalLabel =
    pageCount && pageCount > 0 ? formatBookCount(pageCount, language) : "…";
  const stockCount =
    speciesCount && speciesCount > 0
      ? formatBookCount(speciesCount, language)
      : formatBookCount(5305, language);

  useEffect(() => {
    if (speciesCount && speciesCount > 0) setPageCount(speciesCount);
  }, [speciesCount]);

  useEffect(() => {
    let cancelled = false;
    fetchBookPage(1, scope !== "all", {
      scope,
      search: streamSearch,
      sort,
      language,
    })
      .then(async (first) => {
        if (cancelled) return;
        setPageCount(first.pageCount);
        if (first.pageCount > 1) {
          const last = await fetchBookPage(first.pageCount, scope !== "all", {
            scope,
            search: streamSearch,
            sort,
            language,
          });
          if (!cancelled) setLastSpecies(last.scientificName);
        } else {
          setLastSpecies(first.scientificName);
        }
      })
      .catch(() => {
        /* Count bleibt vom Cover oder leer */
      });
    return () => {
      cancelled = true;
    };
  }, [sort, language, scope, streamSearch]);

  async function jumpToPage(pageNumber: number) {
    setJumping(true);
    try {
      if (onJumpToPage) {
        onJumpToPage(pageNumber);
        return;
      }
      const result = await fetchBookPage(pageNumber, scope !== "all", {
        scope,
        search: streamSearch,
        sort,
        language,
      });
      router.push(bookPageHref(result.speciesId, language));
    } catch {
      onOpenCatalog();
    } finally {
      setJumping(false);
    }
  }

  function jumpToBookmark() {
    if (!bookmark) return;
    if (onJumpToSpecies) {
      onJumpToSpecies(bookmark.speciesId);
      return;
    }
    router.push(bookPageHref(bookmark.speciesId, language));
  }

  function jumpToLastRead() {
    if (!lastPage) return;
    if (onJumpToSpecies) {
      onJumpToSpecies(lastPage.speciesId);
      return;
    }
    router.push(bookPageHref(lastPage.speciesId, language));
  }

  return (
    <div className={`${styles.stage} ${styles.coverStage}`}>
      <article className={styles.page} aria-labelledby="book-front-title">
        {page === "widmung" && (
          <>
            <p className={styles.pageKicker}>{copy.frontMatter}</p>
            <h2 id="book-front-title" className={styles.pageTitle}>
              {copy.dedication}
            </h2>
            <div className={styles.prose}>
              <p className={styles.dedication}>{copy.dedicationBody}</p>
            </div>
          </>
        )}

        {page === "einleitung" && (
          <>
            <p className={styles.pageKicker}>
              {copy.frontMatter} · {totalLabel} {copy.page}
            </p>
            <h2 id="book-front-title" className={styles.pageTitle}>
              {copy.introduction}
            </h2>
            <div className={styles.prose}>
              <p>{copy.introLead}</p>
              <p>{fillBookCopy(copy.introStock, { count: stockCount })}</p>
              <p>{fillBookCopy(copy.introCatalog, { count: totalLabel })}</p>
            </div>
          </>
        )}

        {page === "sprung" && (
          <>
            <p className={styles.pageKicker}>
              {copy.frontMatter} · {totalLabel} {copy.page}
            </p>
            <h2 id="book-front-title" className={styles.pageTitle}>
              {copy.continueReading}
            </h2>
            <div className={styles.jumpList}>
              <BookSortSelect
                id="book-front-sort"
                value={sort}
                language={language}
                onChange={onSortChange}
              />
              <button
                type="button"
                className={styles.jumpBtn}
                disabled={jumping || samplePending}
                onClick={onOpenSample}
              >
                <span className={styles.jumpLabel}>{copy.abiuSample}</span>
                <span className={styles.jumpHint}>Pouteria caimito</span>
              </button>
              <button
                type="button"
                className={styles.jumpBtn}
                disabled={jumping}
                onClick={onOpenCatalog}
              >
                <span className={styles.jumpLabel}>{copy.search}</span>
                <span className={styles.jumpHint}>{copy.findAndFilter}</span>
              </button>
              <button
                type="button"
                className={styles.jumpBtn}
                disabled={jumping}
                onClick={() => void jumpToPage(1)}
              >
                <span className={styles.jumpLabel}>{copy.pageOne}</span>
                <span className={styles.jumpHint}>
                  {copy.firstSpeciesPage} · 1 / {totalLabel}
                </span>
              </button>
              <button
                type="button"
                className={styles.jumpBtn}
                disabled={!pageCount || jumping}
                onClick={() => {
                  if (pageCount) void jumpToPage(pageCount);
                }}
              >
                <span className={styles.jumpLabel}>{copy.lastPage}</span>
                <span className={styles.jumpHint}>
                  {pageCount
                    ? `${lastSpecies ?? copy.lastSpecies} · ${totalLabel} / ${totalLabel}`
                    : copy.pageCountLoading}
                </span>
              </button>
              {lastPage && (
                <button
                  type="button"
                  className={styles.jumpBtn}
                  disabled={jumping}
                  onClick={jumpToLastRead}
                >
                  <span className={styles.jumpLabel}>{copy.lastRead}</span>
                  <span className={styles.jumpHint}>
                    {lastPage.scientificName} · {copy.page} {lastPage.pageNumber}
                  </span>
                </button>
              )}
              <button
                type="button"
                className={styles.jumpBtn}
                disabled={!bookmark || jumping}
                onClick={jumpToBookmark}
              >
                <span className={styles.jumpLabel}>{copy.bookmark}</span>
                <span className={styles.jumpHint}>
                  {bookmark ? bookmark.scientificName : copy.noBookmarkSet}
                </span>
              </button>
            </div>
          </>
        )}

        <div className={styles.pageNav}>
          <button
            type="button"
            className={styles.navBtn}
            onClick={() => {
              if (index <= 0) onCloseCover();
              else onPageChange(FRONT_PAGES[index - 1]);
            }}
          >
            {index <= 0 ? copy.toCover : copy.back}
          </button>
          <p className={styles.pageMeta}>
            {pageLabels[page]} · {index + 1} / {FRONT_PAGES.length}
          </p>
          <button
            type="button"
            className={styles.navBtn}
            disabled={index >= FRONT_PAGES.length - 1}
            onClick={() => onPageChange(FRONT_PAGES[index + 1])}
          >
            {copy.next}
          </button>
        </div>
      </article>
    </div>
  );
}
