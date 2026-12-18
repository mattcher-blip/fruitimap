"use client";

import { PREFILTER_DIMS, type WheelMainId } from "./filter-wheel-config";
import styles from "./FilterAccordion.module.css";

type FilterAccordionProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  selectedDimension: WheelMainId;
  onSelectDimension: (id: WheelMainId) => void;
};

export function FilterAccordion({
  open,
  onOpenChange,
  selectedDimension,
  onSelectDimension,
}: FilterAccordionProps) {
  const selected =
    PREFILTER_DIMS.find((c) => c.id === selectedDimension) ?? PREFILTER_DIMS[0];

  return (
    <div className={styles.wrap}>
      <button
        type="button"
        className={styles.trigger}
        aria-expanded={open}
        aria-label={`Eigenschaft: ${selected.label}`}
        onClick={() => onOpenChange(!open)}
      >
        <span className={styles.triggerLabel}>{selected.label}</span>
        <span className={styles.chevron} aria-hidden>
          {open ? "▴" : "▾"}
        </span>
      </button>

      {open && (
        <div
          className={styles.panel}
          role="listbox"
          aria-label="Eigenschaften"
        >
          {PREFILTER_DIMS.map((dim) => {
            const active = dim.id === selectedDimension;
            return (
              <button
                key={dim.id}
                type="button"
                role="option"
                aria-selected={active}
                title={dim.description}
                className={active ? `${styles.row} ${styles.rowActive}` : styles.row}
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
