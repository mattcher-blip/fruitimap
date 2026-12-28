"use client";

import { bookCopy } from "@/lib/book-copy";
import { BOOK_SORT_OPTIONS, type BookSortMode } from "@/lib/book-sort";
import styles from "./book-reader.module.css";

type BookSortSelectProps = {
  value: BookSortMode;
  onChange: (next: BookSortMode) => void;
  id?: string;
  language?: string;
};

export function BookSortSelect({
  value,
  onChange,
  id = "book-sort",
  language = "de",
}: BookSortSelectProps) {
  const copy = bookCopy(language);
  return (
    <label className={styles.sortLabel} htmlFor={id}>
      {copy.sort}
      <select
        id={id}
        className={styles.sortSelect}
        value={value}
        onChange={(event) => onChange(event.target.value as BookSortMode)}
      >
        {BOOK_SORT_OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>
            {copy.sortLabels[option.value] ?? option.label}
          </option>
        ))}
      </select>
    </label>
  );
}
