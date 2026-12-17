"use client";

import styles from "./ViewModeAccordion.module.css";

export type MapViewMode = "map" | "list";

type ViewModeAccordionProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  mode: MapViewMode;
  onModeChange: (mode: MapViewMode) => void;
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
}: ViewModeAccordionProps) {
  return (
    <div className={styles.wrap}>
      <button
        type="button"
        className={styles.trigger}
        aria-expanded={open}
        aria-controls="fruit-view-mode-panel"
        onClick={() => onOpenChange(!open)}
      >
        <span className={styles.triggerLabel}>
          <span className={styles.sliders} aria-hidden>
            ⚙
          </span>
          Ansicht
        </span>
        <span className={styles.chevron} aria-hidden>
          {open ? "▴" : "▾"}
        </span>
      </button>

      {open && (
        <div id="fruit-view-mode-panel" className={styles.panel}>
          <div className={styles.toggle} role="group" aria-label="Karten- oder Listenansicht">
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
              <span>Kartenansicht</span>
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
              <span>Listenansicht</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
