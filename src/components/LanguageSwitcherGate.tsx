"use client";

import { Suspense } from "react";
import { LanguageSwitcher } from "./LanguageSwitcher";
import styles from "./AppNav.module.css";

export function LanguageSwitcherGate() {
  return (
    <Suspense
      fallback={
        <span className={styles.localeSwitch} aria-hidden>
          <span className={styles.localeSelect}>DE</span>
        </span>
      }
    >
      <LanguageSwitcher />
    </Suspense>
  );
}
