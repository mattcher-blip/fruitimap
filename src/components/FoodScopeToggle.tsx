"use client";

import { bookCopy, formatBookCount } from "@/lib/book-copy";
import {
  ALL_FOOD_PLANTS_FALLBACK_COUNT,
  type FoodScope,
} from "@/lib/catalog/scope";
import styles from "./FoodScopeToggle.module.css";

type FoodScopeToggleProps = {
  value: FoodScope;
  onChange: (scope: FoodScope) => void;
  fruitsCount?: number | null;
  allCount?: number | null;
  disabled?: boolean;
  language?: string;
};

export function FoodScopeToggle({
  value,
  onChange,
  fruitsCount,
  allCount,
  disabled = false,
  language = "de",
}: FoodScopeToggleProps) {
  const copy = bookCopy(language);
  const fruitsLabel =
    typeof fruitsCount === "number"
      ? `${copy.fruitsOnly} (${formatBookCount(fruitsCount, language)})`
      : copy.fruitsOnly;
  const allCountValue =
    typeof allCount === "number" && Number.isFinite(allCount) && allCount > 0
      ? allCount
      : ALL_FOOD_PLANTS_FALLBACK_COUNT;
  const allLabel = `${copy.allFoodPlants} (${formatBookCount(allCountValue, language)})`;

  return (
    <div className={styles.wrap} role="group" aria-label={copy.foodScopeAria}>
      <button
        type="button"
        className={value === "fruits" ? `${styles.btn} ${styles.active}` : styles.btn}
        aria-pressed={value === "fruits"}
        disabled={disabled}
        onClick={() => onChange("fruits")}
      >
        {fruitsLabel}
      </button>
      <button
        type="button"
        className={value === "all" ? `${styles.btn} ${styles.active}` : styles.btn}
        aria-pressed={value === "all"}
        disabled={disabled}
        onClick={() => onChange("all")}
      >
        {allLabel}
      </button>
    </div>
  );
}
