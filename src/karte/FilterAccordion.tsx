"use client";

import { WHEEL_MAIN, type ActiveFilterChip, type WheelMainId } from "./filter-wheel-config";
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
  const selected = WHEEL_MAIN.find((c) => c.id === selectedDimension) ?? WHEEL_MAIN[0];

  return (
    <div className={styles.wrap}>
      <button
        type="button"
        className={styles.trigger}
        aria-expanded={open}
        onClick={() => onOpenChange(!open)}
      >
        <span className={styles.triggerLabel}>
          Vorfilter · {selected.label}
        </span>
        <span className={styles.chevron} aria-hidden>
          {open ? "▴" : "▾"}
        </span>
      </button>

      {chips.length > 0 && (
        <ul className={styles.chips} aria-label="Aktive Filter">
          {chips.map((chip) => (
            <li key={chip.id}>
              <button
                type="button"
                className={styles.chip}
                onClick={() => onRemoveChip(chip)}
                aria-label={`${chip.label} entfernen`}
              >
                <span>{chip.label}</span>
                <span className={styles.chipX} aria-hidden>
                  ×
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {open && (
        <div className={styles.panel} role="listbox" aria-label="Filter-Dimensionen">
          {WHEEL_MAIN.map((dim) => {
            const active = dim.id === selectedDimension;
            return (
              <button
                key={dim.id}
                type="button"
                role="option"
                aria-selected={active}
                className={active ? `${styles.dim} ${styles.dimActive}` : styles.dim}
                style={{ ["--dim-color" as string]: dim.color }}
                onClick={() => onSelectDimension(dim.id)}
              >
                {dim.label}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
