"use client";

import { bookCopy, fillBookCopy, formatBookCount } from "@/lib/book-copy";
import styles from "./book.module.css";

type BookCoverProps = {
  speciesCount: number | null;
  pageNumber?: number;
  pageCount?: number | null;
  samplePending?: boolean;
  language?: string;
  onOpen: () => void;
  onSearch: () => void;
  onOpenSample: () => void;
};

export function BookCover({
  speciesCount,
  pageNumber = 1,
  pageCount,
  samplePending,
  language = "de",
  onOpen,
  onSearch,
  onOpenSample,
}: BookCoverProps) {
  const copy = bookCopy(language);
  const countLabel =
    speciesCount && speciesCount > 0 ? formatBookCount(speciesCount, language) : "…";
  const pageLabel =
    pageCount && pageCount > 0
      ? `${copy.page} ${formatBookCount(pageNumber, language)} / ${formatBookCount(pageCount, language)}`
      : `${copy.page} ${formatBookCount(pageNumber, language)}`;

  return (
    <div className={`${styles.stage} ${styles.coverStage}`}>
      <div className={styles.coverShell}>
        <article className={styles.cover} aria-label={copy.coverAria}>
          <img
            className={styles.coverPhoto}
            src="/Bilder/Fruitimap-Buchcover.jpeg"
            alt={copy.coverAria}
            decoding="async"
            fetchPriority="high"
          />
        </article>
      </div>
      <p className={styles.coverPageLabel}>{pageLabel}</p>
      <p className={styles.coverClaimLine}>
        {fillBookCopy(copy.coverClaim, { count: countLabel })}
      </p>
      <div className={styles.coverActionsPlain}>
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
    </div>
  );
}
