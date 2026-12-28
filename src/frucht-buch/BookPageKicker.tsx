"use client";

import { bookCopy, formatBookCount } from "@/lib/book-copy";
import type { BookLeafMeta } from "@/lib/catalog/types";
import { useBookReaderNav } from "./BookReaderContext";
import styles from "./ArtSteckbrief.module.css";

type BookPageKickerProps = {
  meta: BookLeafMeta;
  language: string;
  fallback?: string;
  className?: string;
};

export function BookPageKicker({
  meta,
  language,
  fallback,
  className,
}: BookPageKickerProps) {
  const copy = bookCopy(language);
  const nav = useBookReaderNav();
  const label =
    meta.pageNumber > 0
      ? `${copy.page} ${formatBookCount(meta.pageNumber, language)} / ${formatBookCount(meta.pageCount, language)}`
      : fallback ??
        `${copy.outsideFilter} · ${formatBookCount(meta.pageCount, language)} ${copy.hits}`;

  const kickerClass = className ?? styles.pageKicker;

  if (nav?.openPageJump && meta.pageNumber > 0) {
    return (
      <button
        type="button"
        className={`${kickerClass} ${styles.pageKickerBtn}`}
        onClick={() => nav.openPageJump?.()}
        aria-label={copy.pageNumber}
      >
        {label}
      </button>
    );
  }

  return <p className={kickerClass}>{label}</p>;
}
