"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { fetchCatalogSearch } from "@/lib/catalog/client";
import { emptySearchState } from "@/lib/filters";
import type { BookBookmark, BookLastPage, FrontPage } from "./book-storage";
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
  onOpenCatalog: () => void;
  onOpenSample: () => void;
  onCloseCover: () => void;
  samplePending?: boolean;
};

export function BookFrontMatter({
  page,
  onPageChange,
  bookmark,
  lastPage,
  onOpenCatalog,
  onOpenSample,
  onCloseCover,
  samplePending,
}: BookFrontMatterProps) {
  const router = useRouter();
  const [jumping, setJumping] = useState(false);
  const index = FRONT_PAGES.indexOf(page);

  async function jumpToPageOne() {
    setJumping(true);
    try {
      const result = await fetchCatalogSearch({
        scope: "fruits",
        search: emptySearchState(),
        page: 1,
        pageSize: 1,
      });
      const first = result.items[0];
      if (first) {
        router.push(`/frucht-buch/${first.id}`);
        return;
      }
      onOpenCatalog();
    } catch {
      onOpenCatalog();
    } finally {
      setJumping(false);
    }
  }

  function jumpToBookmark() {
    if (!bookmark) return;
    router.push(`/frucht-buch/${bookmark.speciesId}`);
  }

  function jumpToLastPage() {
    if (!lastPage) return;
    router.push(`/frucht-buch/${lastPage.speciesId}`);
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
            <p className={styles.pageKicker}>Vorspann</p>
            <h2 id="book-front-title" className={styles.pageTitle}>
              Einleitung
            </h2>
            <div className={styles.prose}>
              <p>
                Fruitimap ist ein Atlas der essbaren Früchte. Jede Art steht auf
                einer eigenen Seite, mit Namen, Herkunft und Merkmalen.
              </p>
              <p>
                Blättern, suchen oder filtern — der Einstieg bleibt gleich.
              </p>
            </div>
          </>
        )}

        {page === "sprung" && (
          <>
            <p className={styles.pageKicker}>Vorspann</p>
            <h2 id="book-front-title" className={styles.pageTitle}>
              Weiterlesen
            </h2>
            <div className={styles.jumpList}>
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
                onClick={() => void jumpToPageOne()}
              >
                <span className={styles.jumpLabel}>Seite 1</span>
                <span className={styles.jumpHint}>Erste Artenseite</span>
              </button>
              <button
                type="button"
                className={styles.jumpBtn}
                disabled={!lastPage || jumping}
                onClick={jumpToLastPage}
              >
                <span className={styles.jumpLabel}>Letzte Seite</span>
                <span className={styles.jumpHint}>
                  {lastPage
                    ? `${lastPage.scientificName} · Seite ${lastPage.pageNumber}`
                    : "Noch keine zuletzt gelesene Seite"}
                </span>
              </button>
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
