"use client";

import type { FilterDef, RangeFilterValue } from "@/lib/filters";
import styles from "./FilterField.module.css";

type FilterFieldProps = {
  filter: FilterDef;
  value: string | string[] | RangeFilterValue | undefined;
  onChange: (next: string | string[] | RangeFilterValue) => void;
  disabled?: boolean;
};

export function FilterField({
  filter,
  value,
  onChange,
  disabled = false,
}: FilterFieldProps) {
  const label = (
    <span className={styles.labelRow}>
      <span className={styles.label}>{filter.label}</span>
      {filter.pro && <span className={styles.proBadge}>Pro</span>}
      {filter.schemaHint && (
        <span className={styles.schemaHint} title={filter.schemaHint}>
          DB
        </span>
      )}
    </span>
  );

  if (filter.control === "select" && filter.options) {
    const strValue = typeof value === "string" ? value : "";
    return (
      <label className={styles.field}>
        {label}
        <select
          className={styles.control}
          value={strValue}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
        >
          <option value="">Alle</option>
          {filter.options.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </label>
    );
  }

  if (filter.control === "multi" && filter.options) {
    const selected = new Set(Array.isArray(value) ? value : []);
    return (
      <fieldset className={styles.field} disabled={disabled}>
        <legend className={styles.labelRow}>
          <span className={styles.label}>{filter.label}</span>
          {filter.pro && <span className={styles.proBadge}>Pro</span>}
        </legend>
        <div className={styles.chips}>
          {filter.options.map((opt) => {
            const active = selected.has(opt.value);
            return (
              <button
                key={opt.value}
                type="button"
                className={active ? `${styles.chip} ${styles.chipActive}` : styles.chip}
                disabled={disabled}
                onClick={() => {
                  const next = new Set(selected);
                  if (active) next.delete(opt.value);
                  else next.add(opt.value);
                  onChange(Array.from(next));
                }}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </fieldset>
    );
  }

  if (filter.control === "range") {
    const range =
      value && typeof value === "object" && !Array.isArray(value)
        ? value
        : { min: "", max: "" };
    return (
      <fieldset className={styles.field} disabled={disabled}>
        <legend className={styles.labelRow}>
          <span className={styles.label}>{filter.label}</span>
          {filter.pro && <span className={styles.proBadge}>Pro</span>}
        </legend>
        <div className={styles.rangeRow}>
          <input
            className={styles.control}
            type="number"
            inputMode="decimal"
            placeholder={filter.placeholderMin ?? "Min"}
            value={range.min}
            disabled={disabled}
            onChange={(e) => onChange({ ...range, min: e.target.value })}
          />
          <span className={styles.rangeSep}>–</span>
          <input
            className={styles.control}
            type="number"
            inputMode="decimal"
            placeholder={filter.placeholderMax ?? "Max"}
            value={range.max}
            disabled={disabled}
            onChange={(e) => onChange({ ...range, max: e.target.value })}
          />
        </div>
      </fieldset>
    );
  }

  const strValue = typeof value === "string" ? value : "";
  return (
    <label className={styles.field}>
      {label}
      <input
        className={styles.control}
        type="text"
        value={strValue}
        disabled={disabled}
        placeholder={filter.placeholder}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}
