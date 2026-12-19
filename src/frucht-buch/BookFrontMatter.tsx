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
  onCloseCover: () => void;
};

export function BookFrontMatter({
  page,
  onPageChange,
  bookmark,
  lastPage,
  onOpenCatalog,
  onCloseCover,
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
    <div className={styles.stage}>
      <article className={styles.page} aria-labelledby="book-front-title">
        {page === "widmung" && (
          <>
            <p className={styles.pageKicker}>Vorspann</p>
            <h2 id="book-front-title" className={styles.pageTitle}>
              Widmung
            </h2>
            <div className={styles.prose}>
              <p className={styles.dedication}>
                Für alle, die Früchte nicht nur schmecken, sondern verstehen
                wollen — ihre Farben, ihre Herkunft und die stille Arbeit der
                Pflanzen, aus denen sie wachsen.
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
                Fruitimap ist als Lexikon angelegt. Jede Art erscheint auf einer
                eigenen Seite, mit Namen, Herkunft und den Merkmalen, die beim
                Wiedererkennen helfen.
              </p>
              <p>
                Blättern Sie in Ruhe. Die Sprache bleibt knapp, die Anordnung
                gleichmäßig — so wie man es von einem Nachschlagewerk erwartet.
              </p>
              <p>
                Von hier aus erreichen Sie die erste Artenseite, Ihr Lesezeichen
                oder das Inhaltsverzeichnis der Arten.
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
            <div className={styles.prose}>
              <p>
                Springen Sie direkt zur ersten Artenseite oder dorthin, wo Sie
                zuletzt gelesen haben.
              </p>
            </div>
            <div className={styles.jumpList}>
              <button
                type="button"
                className={styles.jumpBtn}
                disabled={jumping}
                onClick={() => void jumpToPageOne()}
              >
                <span className={styles.jumpLabel}>Seite 1</span>
                <span className={styles.jumpHint}>
                  Zur ersten Artenseite des Frucht-Buchs
                </span>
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
                <span className={styles.jumpLabel}>Zum Lesezeichen springen</span>
                <span className={styles.jumpHint}>
                  {bookmark
                    ? bookmark.scientificName
                    : "Noch kein Lesezeichen gesetzt"}
                </span>
              </button>
              <button
                type="button"
                className={styles.jumpBtn}
                disabled={jumping}
                onClick={onOpenCatalog}
              >
                <span className={styles.jumpLabel}>Inhaltsverzeichnis</span>
                <span className={styles.jumpHint}>
                  Alle Arten durchsuchen und filtern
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
