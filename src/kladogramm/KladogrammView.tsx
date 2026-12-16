"use client";

import { useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { SearchFilters } from "@/components/search-filters";
import { ProHint } from "@/components/ProHint";
import { BookTransitLinks } from "@/components/BookTransitLinks";
import moduleStyles from "@/components/ModulePage.module.css";
import { emptySearchState, type SearchState } from "@/lib/filters";
import { buildCladogramTree } from "@/lib/cladogram";
import { getSteckbriefById } from "@/lib/species";
import { CladogramTree } from "./CladogramTree";
import styles from "./kladogramm.module.css";

export function KladogrammView() {
  const params = useSearchParams();
  const focusGenus = params.get("genus");
  const focusSpecies = params.get("species");

  const [search, setSearch] = useState<SearchState>(() => {
    const base = emptySearchState();
    if (focusGenus) {
      return { ...base, filters: { ...base.filters, genus: focusGenus } };
    }
    return base;
  });
  const [selectedId, setSelectedId] = useState<string | null>(focusSpecies);

  const tree = useMemo(
    () => buildCladogramTree(search, focusGenus),
    [search, focusGenus],
  );

  const selected = selectedId ? getSteckbriefById(selectedId) : undefined;

  return (
    <>
      <div className={styles.toolbar}>
        <BookTransitLinks speciesId={selectedId} />
        {(focusGenus || focusSpecies) && (
          <p className={styles.focusNote}>
            Fokus
            {focusGenus ? ` · Gattung ${focusGenus}` : ""}
            {focusSpecies ? ` · Art ${focusSpecies}` : ""}
          </p>
        )}
      </div>

      <div className={styles.layout}>
        <section className={styles.main}>
          <CladogramTree
            tree={tree}
            focusGenus={focusGenus}
            selectedSpeciesId={selectedId}
            onSelectSpecies={setSelectedId}
          />
          <ProHint feature="Interaktive Zoom-Bäume und Verwandten-Pfade" />
        </section>

        <aside className={styles.side}>
          <section className={moduleStyles.section}>
            <SearchFilters
              title="Taxonomie-Filter"
              showProGates
              onChange={setSearch}
            />
          </section>

          {selected && (
            <section className={styles.detail}>
              <h2 className={styles.detailTitle}>{selected.species.scientific_name}</h2>
              <p className={styles.detailMeta}>
                {selected.family.scientific_name} · {selected.genus.scientific_name}
              </p>
              <p className={styles.detailText}>
                {selected.species.description ?? "Keine Beschreibung."}
              </p>
              <BookTransitLinks speciesId={selected.species.id} />
            </section>
          )}
        </aside>
      </div>
    </>
  );
}
