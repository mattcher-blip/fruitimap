"use client";

import { formatCount } from "@/lib/catalog/scope";
import styles from "./book.module.css";

type BookCoverProps = {
  speciesCount: number | null;
  samplePending?: boolean;
  onOpen: () => void;
  onSearch: () => void;
  onOpenSample: () => void;
};

function AtlasGlobe() {
  return (
    <div className={styles.globe} aria-hidden>
      <span className={styles.globeGlow} />
      <span className={styles.globeBody} />
      <span className={styles.globeMeridian} />
      <span className={styles.globeParallel} />
    </div>
  );
}

export function BookCover({
  speciesCount,
  samplePending,
  onOpen,
  onSearch,
  onOpenSample,
}: BookCoverProps) {
  const countLabel =
    speciesCount && speciesCount > 0 ? formatCount(speciesCount) : "5.305";

  return (
    <div className={`${styles.stage} ${styles.coverStage}`}>
      <div className={styles.coverShell}>
        <article className={styles.cover} aria-label="Fruitimap Buchcover">
          <div className={styles.coverGrid} aria-hidden />
          <header className={styles.coverTop}>
            <p className={styles.coverBrand}>Fruitimap</p>
            <p className={styles.coverMeta}>Atlas · 2026</p>
          </header>
          <div className={styles.coverHero}>
            <AtlasGlobe />
            <p className={styles.kicker}>Frucht-Lexikon</p>
            <h1 className={styles.title}>
              Das größte
              <br />
              Frucht-Lexikon
              <br />
              der Erde
            </h1>
            <p className={styles.claim}>
              {countLabel} Arten. Eine Weltkugel. Jede Frucht auf einer eigenen
              Seite.
            </p>
          </div>
          <div className={styles.coverActions}>
            <button type="button" className={styles.openBtn} onClick={onOpen}>
              Buch öffnen
            </button>
            <div className={styles.coverLinks}>
              <button
                type="button"
                className={styles.coverLink}
                disabled={samplePending}
                onClick={onOpenSample}
              >
                Abiu-Musterseite
              </button>
              <button type="button" className={styles.coverLink} onClick={onSearch}>
                Suche
              </button>
            </div>
          </div>
        </article>
      </div>
    </div>
  );
}
