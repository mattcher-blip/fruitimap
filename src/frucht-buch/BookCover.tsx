"use client";

import { bookCopy, fillBookCopy, formatBookCount } from "@/lib/book-copy";
import styles from "./book.module.css";

type BookCoverProps = {
  speciesCount: number | null;
  samplePending?: boolean;
  language?: string;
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
  language = "de",
  onOpen,
  onSearch,
  onOpenSample,
}: BookCoverProps) {
  const copy = bookCopy(language);
  const countLabel =
    speciesCount && speciesCount > 0 ? formatBookCount(speciesCount, language) : "…";
  const titleLines = copy.coverTitle.split("\n");

  return (
    <div className={`${styles.stage} ${styles.coverStage}`}>
      <div className={styles.coverShell}>
        <article className={styles.cover} aria-label={copy.coverAria}>
          <div className={styles.coverGrid} aria-hidden />
          <header className={styles.coverTop}>
            <p className={styles.coverBrand}>Fruitimap</p>
            <p className={styles.coverMeta}>{copy.atlasMeta}</p>
          </header>
          <div className={styles.coverHero}>
            <AtlasGlobe />
            <p className={styles.kicker}>{copy.fruitLexicon}</p>
            <h1 className={styles.title}>
              {titleLines.map((line, index) => (
                <span key={`${line}-${index}`}>
                  {index > 0 ? <br /> : null}
                  {line}
                </span>
              ))}
            </h1>
            <p className={styles.claim}>
              {fillBookCopy(copy.coverClaim, { count: countLabel })}
            </p>
          </div>
          <div className={styles.coverActions}>
            <button type="button" className={styles.openBtn} onClick={onOpen}>
              {copy.openBook}
            </button>
            <div className={styles.coverLinks}>
              <button
                type="button"
                className={styles.coverLink}
                disabled={samplePending}
                onClick={onOpenSample}
              >
                {copy.abiuSample}
              </button>
              <button type="button" className={styles.coverLink} onClick={onSearch}>
                {copy.search}
              </button>
            </div>
          </div>
        </article>
      </div>
    </div>
  );
}
