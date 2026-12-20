"use client";

import { usePathname } from "next/navigation";
import { requestBookFilters } from "@/frucht-buch/book-storage";
import styles from "./AppNav.module.css";

function isBookReaderPath(pathname: string) {
  if (!pathname.startsWith("/frucht-buch/")) return false;
  const rest = pathname.slice("/frucht-buch/".length);
  if (rest === "notizblock" || rest === "wunschliste") return false;
  if (rest.startsWith("gattung/")) return rest.split("/").length === 2;
  return !rest.includes("/");
}

function FilterIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
      <path
        d="M4 6.5h16M7 12h10M10 17.5h4"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function BookFilterButton() {
  const pathname = usePathname();
  if (!isBookReaderPath(pathname)) return null;

  return (
    <button
      type="button"
      className={styles.themeToggle}
      aria-label="Suche und Filter öffnen"
      title="Suche und Filter"
      onClick={() => requestBookFilters()}
    >
      <FilterIcon />
    </button>
  );
}
