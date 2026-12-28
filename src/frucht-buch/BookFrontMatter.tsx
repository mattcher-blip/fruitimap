"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { fetchBookPage } from "@/lib/catalog/client";
import { formatCount } from "@/lib/catalog/scope";
import { emptySearchState, type SearchState } from "@/lib/filters";
import type { FoodScope } from "@/lib/catalog/scope";
import type { BookBookmark, BookLastPage, FrontPage } from "./book-storage";
import { BookSortSelect } from "./BookSortSelect";
import type { BookSortMode } from "@/lib/book-sort";
import { bookPageHref } from "@/lib/book-pages";
import styles from "./book.module.css";

const FRONT_PAGES: FrontPage[] = ["widmung", "einleitung", "sprung"];

const PAGE_LABELS: Record<FrontPage, string> = {
  widmung: "Widmung",
  einleitung: "Einleitung",
  sprung: "Sprung",
};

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
  language,
  onSortChange,
  scope = "fruits",
  search,
  onJumpToPage,
  onJumpToSpecies,
}: BookFrontMatterProps) {
  const streamSearch = search ?? emptySearchState();
  const router = useRouter();
  const [jumping, setJumping] = useState(false);
  const [pageCount, setPageCount] = useState<number | null>(
    speciesCount && speciesCount > 0 ? speciesCount : null,
  );
  const [lastSpecies, setLastSpecies] = useState<string | null>(null);
  const index = FRONT_PAGES.indexOf(page);
  const totalLabel =
    pageCount && pageCount > 0 ? formatCount(pageCount) : "…";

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
            <p className={styles.pageKicker}>Vorspann</p>
            <h2 id="book-front-title" className={styles.pageTitle}>
              Widmung
            </h2>
            <div className={styles.prose}>
              <p className={styles.dedication}>
                Für alle, die Früchte verstehen wollen — Farbe, Herkunft und
                die Arbeit der Pflanze dahinter.
              </p>
            </div>
          </>
        )}

        {page === "einleitung" && (
          <>
            <p className={styles.pageKicker}>Vorspann · {totalLabel} Seiten</p>
            <h2 id="book-front-title" className={styles.pageTitle}>
              Einleitung
            </h2>
            <div className={styles.prose}>
              <p>
                Fruitimap ist ein Atlas der essbaren Früchte. Jede Art steht auf
                einer eigenen Seite, mit Namen, Herkunft und Merkmalen.
              </p>
              <p>
                Der derzeit importierte Kernbestand umfasst{" "}
                {speciesCount && speciesCount > 0
                  ? formatCount(speciesCount)
                  : "5.305"}{" "}
                essbare Fruchtarten. Diese Zahl wächst laufend um weitere essbare
                Arten, etwa aus Eugenia, Myrcia, Garcinia und anderen Gattungen.
                Bei Sortierung nach Familie oder wissenschaftlichem Namen folgen
                nach unvollständigen Gattungen kurze Ausblickseiten.
              </p>
              <p>
                Der Katalog umfasst {totalLabel} Seiten in der aktuellen
                Sortierung, standardmäßig kuratiert mit Foto-Priorität. Blättern,
                suchen oder filtern — der Einstieg bleibt gleich.
              </p>
            </div>
          </>
        )}

        {page === "sprung" && (
          <>
            <p className={styles.pageKicker}>Vorspann · {totalLabel} Seiten</p>
            <h2 id="book-front-title" className={styles.pageTitle}>
              Weiterlesen
            </h2>
            <div className={styles.jumpList}>
              <BookSortSelect
                id="book-front-sort"
                value={sort}
                onChange={onSortChange}
              />
              <button
                type="button"
                className={styles.jumpBtn}
                disabled={jumping || samplePending}
                onClick={onOpenSample}
              >
                <span className={styles.jumpLabel}>Abiu-Musterseite</span>
                <span className={styles.jumpHint}>Pouteria caimito</span>
              </button>
              <button
                type="button"
                className={styles.jumpBtn}
                disabled={jumping}
                onClick={onOpenCatalog}
              >
                <span className={styles.jumpLabel}>Suche</span>
                <span className={styles.jumpHint}>Arten finden und filtern</span>
              </button>
              <button
                type="button"
                className={styles.jumpBtn}
                disabled={jumping}
                onClick={() => void jumpToPage(1)}
              >
                <span className={styles.jumpLabel}>Seite 1</span>
                <span className={styles.jumpHint}>
                  Erste Artenseite · 1 / {totalLabel}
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
                <span className={styles.jumpLabel}>Letzte Seite</span>
                <span className={styles.jumpHint}>
                  {pageCount
                    ? `${lastSpecies ?? "Letzte Art"} · ${totalLabel} / ${totalLabel}`
                    : "Seitenzahl wird geladen"}
                </span>
              </button>
              {lastPage && (
                <button
                  type="button"
                  className={styles.jumpBtn}
                  disabled={jumping}
                  onClick={jumpToLastRead}
                >
                  <span className={styles.jumpLabel}>Zuletzt gelesen</span>
                  <span className={styles.jumpHint}>
                    {lastPage.scientificName} · Seite {lastPage.pageNumber}
                  </span>
                </button>
              )}
              <button
                type="button"
                className={styles.jumpBtn}
                disabled={!bookmark || jumping}
                onClick={jumpToBookmark}
              >
                <span className={styles.jumpLabel}>Lesezeichen</span>
                <span className={styles.jumpHint}>
                  {bookmark
                    ? bookmark.scientificName
                    : "Noch kein Lesezeichen gesetzt"}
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
            {index <= 0 ? "Zum Cover" : "Zurück"}
          </button>
          <p className={styles.pageMeta}>
            {PAGE_LABELS[page]} · {index + 1} / {FRONT_PAGES.length}
          </p>
          <button
            type="button"
            className={styles.navBtn}
            disabled={index >= FRONT_PAGES.length - 1}
            onClick={() => onPageChange(FRONT_PAGES[index + 1])}
          >
            Weiter
          </button>
        </div>
      </article>
    </div>
  );
}
