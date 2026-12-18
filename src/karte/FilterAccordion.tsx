"use client";

import {
  PREFILTER_DIMS,
  wheelCategoryById,
  type ActiveFilterChip,
  type WheelMainId,
} from "./filter-wheel-config";
import styles from "./FilterAccordion.module.css";

type FilterAccordionProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  selectedDimension: WheelMainId;
  onSelectDimension: (id: WheelMainId) => void;
  chips: ActiveFilterChip[];
  onRemoveChip: (chip: ActiveFilterChip) => void;
};

export function FilterAccordion({
  open,
  onOpenChange,
  selectedDimension,
  onSelectDimension,
  chips,
  onRemoveChip,
}: FilterAccordionProps) {
  const selected =
    PREFILTER_DIMS.find((c) => c.id === selectedDimension) ?? PREFILTER_DIMS[0];
  const activeDimIds = new Set(chips.map((c) => c.categoryId));

  return (
    <div className={styles.wrap}>
      <button
        type="button"
        className={styles.trigger}
        aria-expanded={open}
        aria-label={`Filter: ${selected.label}`}
        onClick={() => onOpenChange(!open)}
      >
        <span className={styles.triggerLabel}>{selected.label}</span>
        <span className={styles.chevron} aria-hidden>
          {open ? "▴" : "▾"}
        </span>
      </button>

      {chips.length > 0 && (
        <ul className={styles.chips} aria-label="Aktive Filter">
          {chips.map((chip) => {
            const color = wheelCategoryById(chip.categoryId).color;
            return (
              <li key={chip.id}>
                <button
                  type="button"
                  className={styles.chip}
                  style={{ ["--chip-color" as string]: color }}
                  onClick={() => onRemoveChip(chip)}
                  aria-label={`${chip.label} entfernen`}
                >
                  <span className={styles.chipDot} aria-hidden />
                  <span className={styles.chipLabel}>{chip.label}</span>
                  <span className={styles.chipX} aria-hidden>
                    ×
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {open && (
        <div
          className={styles.panel}
          role="listbox"
          aria-label="Filter-Dimensionen"
        >
          {PREFILTER_DIMS.map((dim) => {
            const active = dim.id === selectedDimension;
            const hasChip = activeDimIds.has(dim.id);
            return (
              <button
                key={dim.id}
                type="button"
                role="option"
                aria-selected={active}
                title={dim.description}
                className={[
                  styles.row,
                  active && styles.rowActive,
                  hasChip && styles.rowSet,
                ]
                  .filter(Boolean)
                  .join(" ")}
                style={{ ["--dim-color" as string]: dim.color }}
                onClick={() => onSelectDimension(dim.id)}
              >
                <span className={styles.rowDot} aria-hidden />
                <span className={styles.rowLabel}>{dim.label}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
