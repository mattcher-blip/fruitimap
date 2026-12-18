"use client";

import {
  allFoodPlantsLabel,
  formatCount,
  type FoodScope,
} from "@/lib/catalog/scope";
import styles from "./ViewModeAccordion.module.css";

export type MapViewMode = "map" | "list";

type ViewModeAccordionProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: MapViewMode;
  onModeChange: (mode: MapViewMode) => void;
  scope: FoodScope;
  onScopeChange: (scope: FoodScope) => void;
  fruitsCount?: number | null;
  allCount?: number | null;
  scopeDisabled?: boolean;
};

function MapIcon() {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden fill="none" stroke="currentColor" strokeWidth="2">
      <polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21" />
      <line x1="9" y1="3" x2="9" y2="18" />
      <line x1="15" y1="6" x2="15" y2="21" />
    </svg>
  );
}

function ListIcon() {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden fill="none" stroke="currentColor" strokeWidth="2">
      <line x1="8" y1="6" x2="21" y2="6" />
      <line x1="8" y1="12" x2="21" y2="12" />
      <line x1="8" y1="18" x2="21" y2="18" />
      <line x1="3" y1="6" x2="3.01" y2="6" />
      <line x1="3" y1="12" x2="3.01" y2="12" />
      <line x1="3" y1="18" x2="3.01" y2="18" />
    </svg>
  );
}

export function ViewModeAccordion({
  open,
  onOpenChange,
  mode,
  onModeChange,
  scope,
  onScopeChange,
  fruitsCount,
  allCount,
  scopeDisabled = false,
}: ViewModeAccordionProps) {
  const fruitsLabel =
    typeof fruitsCount === "number"
      ? `Essbare Früchte (${formatCount(fruitsCount)})`
      : "Essbare Früchte";

  return (
    <div className={styles.wrap}>
      <button
        type="button"
        className={styles.trigger}
        aria-expanded={open}
        aria-controls="fruit-view-mode-panel"
        onClick={() => onOpenChange(!open)}
      >
        <span className={styles.triggerLabel}>Ansicht</span>
        <span className={styles.chevron} aria-hidden>
          {open ? "▴" : "▾"}
        </span>
      </button>

      {open && (
        <div id="fruit-view-mode-panel" className={styles.panel}>
          <div
            className={styles.scopeList}
            role="group"
            aria-label="Nahrungspflanzen-Filter"
          >
            <button
              type="button"
              className={
                scope === "fruits"
                  ? `${styles.scopeBtn} ${styles.scopeActive}`
                  : styles.scopeBtn
              }
              aria-pressed={scope === "fruits"}
              disabled={scopeDisabled}
              onClick={() => onScopeChange("fruits")}
            >
              {fruitsLabel}
            </button>
            <button
              type="button"
              className={
                scope === "all"
                  ? `${styles.scopeBtn} ${styles.scopeActive}`
                  : styles.scopeBtn
              }
              aria-pressed={scope === "all"}
              disabled={scopeDisabled}
              onClick={() => onScopeChange("all")}
            >
              {allFoodPlantsLabel(allCount)}
            </button>
          </div>

          <div
            className={styles.toggle}
            role="group"
            aria-label="Karten- oder Listenansicht"
          >
            <button
              type="button"
              className={
                mode === "map"
                  ? `${styles.segment} ${styles.segmentActive}`
                  : styles.segment
              }
              aria-pressed={mode === "map"}
              onClick={() => onModeChange("map")}
            >
              <MapIcon />
              <span>Karte</span>
            </button>
            <button
              type="button"
              className={
                mode === "list"
                  ? `${styles.segment} ${styles.segmentActive}`
                  : styles.segment
              }
              aria-pressed={mode === "list"}
              onClick={() => onModeChange("list")}
            >
              <ListIcon />
              <span>Liste</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
