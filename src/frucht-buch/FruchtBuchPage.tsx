"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, useTransition } from "react";
import { SearchFilters } from "@/components/search-filters";
import { FoodScopeToggle } from "@/components/FoodScopeToggle";
import { ProHint } from "@/components/ProHint";
import moduleStyles from "@/components/ModulePage.module.css";
import { fetchCatalogSearch, fetchScopeCounts } from "@/lib/catalog/client";
import { formatCount, type FoodScope } from "@/lib/catalog/scope";
import type { SpeciesListItem } from "@/lib/catalog/types";
import type { SearchState } from "@/lib/filters";
import { emptySearchState } from "@/lib/filters";
import { SpeciesCard } from "./SpeciesCard";
import styles from "./frucht-buch.module.css";

const PAGE_SIZE = 24;

export function FruchtBuchPage() {
  const [search, setSearch] = useState<SearchState>(emptySearchState());
  const [scope, setScope] = useState<FoodScope>("fruits");
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<SpeciesListItem[]>([]);
  const [total, setTotal] = useState(0);
  const [source, setSource] = useState<"supabase" | "demo">("demo");
  const [fruitsCount, setFruitsCount] = useState<number | null>(null);
  const [allCount, setAllCount] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const loadCounts = useCallback(() => {
    fetchScopeCounts()
      .then((c) => {
        setFruitsCount(c.fruits);
        setAllCount(c.all);
      })
      .catch(() => {
        /* Demo-Fallback im Toggle-Label */
      });
  }, []);

  const loadPage = useCallback(
    (nextSearch: SearchState, nextScope: FoodScope, nextPage: number) => {
      startTransition(async () => {
        setError(null);
        try {
          const result = await fetchCatalogSearch({
            scope: nextScope,
            search: nextSearch,
            page: nextPage,
            pageSize: PAGE_SIZE,
          });
          setItems(result.items);
          setTotal(result.total);
          setSource(result.source);
          setPage(result.page);
        } catch (err) {
          setError(err instanceof Error ? err.message : "Laden fehlgeschlagen");
          setItems([]);
          setTotal(0);
        }
      });
    },
    [],
  );

  useEffect(() => {
    loadCounts();
  }, [loadCounts]);

  useEffect(() => {
    const handle = window.setTimeout(() => {
      loadPage(search, scope, 1);
    }, 220);
    return () => window.clearTimeout(handle);
  }, [search, scope, loadPage]);

  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <main className={moduleStyles.page}>
      <header className={moduleStyles.intro}>
        <h1 className={moduleStyles.title}>Frucht-Buch</h1>
        <p className={moduleStyles.lead}>
          Live-Katalog aus Supabase — standardmäßig essbare Früchte, mit Umschalter für alle
          Nahrungspflanzen.
        </p>
      </header>

      <nav className={moduleStyles.subnav} aria-label="Frucht-Buch Bereiche">
        <Link href="/frucht-buch" className={`${moduleStyles.sublink} ${moduleStyles.sublinkActive}`}>
          Arten
        </Link>
        <Link href="/frucht-buch/notizblock" className={moduleStyles.sublink}>
          Notizblock
        </Link>
        <Link href="/frucht-buch/wunschliste" className={moduleStyles.sublink}>
          Wunschliste
        </Link>
      </nav>

      <div className={styles.scopeRow}>
        <FoodScopeToggle
          value={scope}
          onChange={(next) => {
            setScope(next);
            setPage(1);
          }}
          fruitsCount={fruitsCount}
          allCount={allCount}
          disabled={pending}
        />
        <p className={styles.sourceNote}>
          Quelle: {source === "supabase" ? "Supabase Live" : "Demo-Fallback"}
          {pending ? " · lädt …" : ""}
        </p>
      </div>

      <div className={moduleStyles.split}>
        <section className={moduleStyles.section}>
          <SearchFilters
            title="Suche & Filter"
            showSchemaHints
            showProGates
            onChange={(next) => {
              setSearch(next);
              setPage(1);
            }}
          />
        </section>
        <section className={styles.results}>
          <div className={styles.resultsHead}>
            <h2 className={moduleStyles.sectionTitle}>
              Treffer ({formatCount(total)})
            </h2>
            <ProHint compact feature="Gespeicherte Filtersätze" />
          </div>

          {error && <p className={moduleStyles.muted}>{error}</p>}

          <div className={styles.grid}>
            {items.map((item) => (
              <SpeciesCard
                key={item.id}
                id={item.id}
                scientificName={item.scientificName}
                family={item.family}
                genus={item.genus}
                summary={item.description ?? item.distribution ?? undefined}
              />
            ))}
            {!pending && items.length === 0 && (
              <p className={moduleStyles.muted}>Keine Arten für diese Filter.</p>
            )}
          </div>

          {total > PAGE_SIZE && (
            <div className={styles.pager}>
              <button
                type="button"
                className={styles.pagerBtn}
                disabled={pending || page <= 1}
                onClick={() => loadPage(search, scope, page - 1)}
              >
                Zurück
              </button>
              <span className={styles.pagerMeta}>
                Seite {page} / {pageCount}
              </span>
              <button
                type="button"
                className={styles.pagerBtn}
                disabled={pending || page >= pageCount}
                onClick={() => loadPage(search, scope, page + 1)}
              >
                Weiter
              </button>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
