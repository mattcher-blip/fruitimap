"use client";

import { useState } from "react";
import {
  emptySearchState,
  freeFilters,
  proFilters,
  type FilterKey,
  type FilterValue,
  type SearchState,
} from "@/lib/filters";
import { ProHint } from "@/components/ProHint";
import { FilterField } from "./FilterField";
import styles from "./SearchFilters.module.css";

export type SearchFiltersProps = {
  title?: string;
  showProGates?: boolean;
  /** Zeigt Schema-Hinweise (DB) an den Filtern */
  showSchemaHints?: boolean;
  initialState?: SearchState;
  onChange?: (state: SearchState) => void;
};

export function SearchFilters({
  title = "Suche & Filter",
  showProGates = true,
  showSchemaHints = false,
  initialState,
  onChange,
}: SearchFiltersProps) {
  const [state, setState] = useState<SearchState>(
    initialState ?? emptySearchState(),
  );

  function emit(next: SearchState) {
    setState(next);
    onChange?.(next);
  }

  function setQuery(query: string) {
    emit({ ...state, query });
  }

  function setFilter(key: FilterKey, value: FilterValue) {
    emit({
      ...state,
      filters: { ...state.filters, [key]: value },
    });
  }

  function reset() {
    emit(emptySearchState());
  }

  const base = freeFilters().map((f) =>
    showSchemaHints ? f : { ...f, schemaHint: undefined },
  );
  const advanced = proFilters().map((f) =>
    showSchemaHints ? f : { ...f, schemaHint: undefined },
  );

  return (
    <section className={styles.panel} aria-label={title}>
      <header className={styles.header}>
        <div className={styles.titleRow}>
          <h2 className={styles.title}>{title}</h2>
          <button type="button" className={styles.reset} onClick={reset}>
            Zurücksetzen
          </button>
        </div>
        <label className={styles.searchLabel}>
          <span className={styles.srOnly}>Freitextsuche</span>
          <input
            className={styles.search}
            type="search"
            value={state.query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Art, Trivialname, Synonym …"
            autoComplete="off"
          />
        </label>
        <p className={styles.hint}>
          Sucht in <code>species</code>, <code>vernacular_names</code>,{" "}
          <code>taxonomic_synonyms</code> und <code>search_document</code>.
        </p>
      </header>

      <div className={styles.grid}>
        {base.map((filter) => (
          <FilterField
            key={filter.key}
            filter={filter}
            value={state.filters[filter.key]}
            onChange={(next) => setFilter(filter.key, next)}
          />
        ))}
      </div>

      {showProGates && advanced.length > 0 && (
        <div className={styles.proBlock}>
          <div className={styles.proHead}>
            <h3 className={styles.proTitle}>Erweiterte Filter</h3>
            <ProHint
              compact
              feature="Verwandte, Haltbarkeit, Samenanzahl und Alleinstellungsmerkmal"
            />
          </div>
          <div className={`${styles.grid} ${styles.proGrid}`}>
            {advanced.map((filter) => (
              <FilterField
                key={filter.key}
                filter={filter}
                value={state.filters[filter.key]}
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
