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
  const options = BOOK_SORT_OPTIONS.some((option) => option.value === value)
    ? BOOK_SORT_OPTIONS
    : [...BOOK_SORT_OPTIONS, { value, label: copy.sortLabels[value] ?? value }];
  return (
    <label className={styles.sortLabel} htmlFor={id}>
      {copy.sort}
      <select
        id={id}
        className={styles.sortSelect}
        value={value}
        onChange={(event) => onChange(event.target.value as BookSortMode)}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {copy.sortLabels[option.value] ?? option.label}
          </option>
        ))}
      </select>
    </label>
  );
}
