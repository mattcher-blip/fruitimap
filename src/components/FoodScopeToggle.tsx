"use client";

import {
  allFoodPlantsLabel,
  formatCount,
  type FoodScope,
} from "@/lib/catalog/scope";
import styles from "./FoodScopeToggle.module.css";

type FoodScopeToggleProps = {
  value: FoodScope;
  onChange: (scope: FoodScope) => void;
  fruitsCount?: number | null;
  allCount?: number | null;
  disabled?: boolean;
};

export function FoodScopeToggle({
  value,
  onChange,
  fruitsCount,
  allCount,
  disabled = false,
}: FoodScopeToggleProps) {
  const fruitsLabel =
    typeof fruitsCount === "number"
      ? `Essbare Früchte (${formatCount(fruitsCount)})`
      : "Essbare Früchte";

  return (
    <div className={styles.wrap} role="group" aria-label="Nahrungspflanzen-Filter">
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
        {allFoodPlantsLabel(allCount)}
      </button>
    </div>
  );
}
