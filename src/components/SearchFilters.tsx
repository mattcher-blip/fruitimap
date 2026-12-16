"use client";

import { useState } from "react";
import {
  SEARCH_FILTERS,
  emptyFilterValues,
  type FilterDef,
  type FilterValues,
} from "@/lib/filters";
import { ProHint } from "./ProHint";
import styles from "./SearchFilters.module.css";

type SearchFiltersProps = {
  title?: string;
  showProGates?: boolean;
  onChange?: (values: FilterValues) => void;
};

export function SearchFilters({
  title = "Suchfilter",
  showProGates = true,
  onChange,
}: SearchFiltersProps) {
  const [values, setValues] = useState<FilterValues>(emptyFilterValues);
  const [query, setQuery] = useState("");

  function update(key: FilterDef["key"], next: string | string[]) {
    const merged = { ...values, [key]: next };
    setValues(merged);
    onChange?.(merged);
  }

  const freeFilters = SEARCH_FILTERS.filter((f) => !f.pro);
  const proFilters = SEARCH_FILTERS.filter((f) => f.pro);

  return (
    <section className={styles.panel} aria-label={title}>
      <header className={styles.header}>
        <h2 className={styles.title}>{title}</h2>
        <label className={styles.searchLabel}>
          <span className={styles.srOnly}>Freitextsuche</span>
          <input
            className={styles.search}
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Art, Trivialname, Synonym …"
          />
        </label>
      </header>

      <div className={styles.grid}>
        {freeFilters.map((filter) => (
          <FilterField
            key={filter.key}
            filter={filter}
            value={values[filter.key]}
            onChange={(next) => update(filter.key, next)}
          />
        ))}
      </div>

      {showProGates && proFilters.length > 0 && (
        <div className={styles.proBlock}>
          <ProHint feature="Verwandte, Haltbarkeit, Samenanzahl und Alleinstellungsmerkmal" />
          <div className={`${styles.grid} ${styles.proGrid}`} aria-disabled="true">
            {proFilters.map((filter) => (
              <FilterField
                key={filter.key}
                filter={filter}
                value={values[filter.key]}
                onChange={() => undefined}
                disabled
              />
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

function FilterField({
  filter,
  value,
  onChange,
  disabled = false,
}: {
  filter: FilterDef;
  value: string | string[] | undefined;
  onChange: (next: string | string[]) => void;
  disabled?: boolean;
}) {
  const strValue = Array.isArray(value) ? value.join(",") : value ?? "";

  if (filter.control === "select" && filter.options) {
    return (
      <label className={styles.field}>
        <span className={styles.label}>{filter.label}</span>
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
    const selected = new Set(Array.isArray(value) ? value : strValue ? strValue.split(",") : []);
    return (
      <fieldset className={styles.field} disabled={disabled}>
        <legend className={styles.label}>{filter.label}</legend>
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

  return (
    <label className={styles.field}>
      <span className={styles.label}>{filter.label}</span>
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
