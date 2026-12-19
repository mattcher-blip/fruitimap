"use client";

import { useEffect, useState } from "react";
import {
  applyBookTheme,
  readBookTheme,
  subscribeBookTheme,
  writeBookTheme,
  type BookTheme,
} from "@/frucht-buch/book-storage";
import styles from "./AppNav.module.css";

function SunIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
      <circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <path
        d="M12 2.8v2.2M12 19v2.2M2.8 12h2.2M19 12h2.2M5.1 5.1l1.6 1.6M17.3 17.3l1.6 1.6M18.9 5.1l-1.6 1.6M6.7 17.3l-1.6 1.6"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

function MoonIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
      <path
        d="M16.8 3.4a8.4 8.4 0 1 0 3.8 15.2 7.1 7.1 0 0 1-3.8-15.2Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function BookThemeToggle() {
  const [theme, setTheme] = useState<BookTheme>("light");

  useEffect(() => {
    const current = readBookTheme();
    setTheme(current);
    applyBookTheme(current);
    return subscribeBookTheme((next) => {
      setTheme(next);
      applyBookTheme(next);
    });
  }, []);

  const nextTheme: BookTheme = theme === "light" ? "dark" : "light";
  const label =
    theme === "light" ? "Dunkle Buchansicht einschalten" : "Helle Buchansicht einschalten";

  return (
    <button
      type="button"
      className={styles.themeToggle}
      aria-label={label}
      title={theme === "light" ? "Hell" : "Dunkel"}
      aria-pressed={theme === "dark"}
      onClick={() => writeBookTheme(nextTheme)}
    >
      {theme === "light" ? <SunIcon /> : <MoonIcon />}
    </button>
  );
}
