"use client";

import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import { useSearchParams } from "next/navigation";
import { SearchFilters } from "@/components/search-filters";
import { FoodScopeToggle } from "@/components/FoodScopeToggle";
import { ProHint } from "@/components/ProHint";
import { BookTransitLinks } from "@/components/BookTransitLinks";
import { fetchCatalogSpots, fetchScopeCounts } from "@/lib/catalog/client";
import { formatCount, type FoodScope } from "@/lib/catalog/scope";
import type { CatalogSpot } from "@/lib/catalog/types";
import { emptySearchState, type SearchState } from "@/lib/filters";
import { clusterSpots, type FruitSpot } from "@/lib/spots";
import { MapCanvas } from "./MapCanvas";
import { SpotPanel } from "./SpotPanel";
import styles from "./karte.module.css";

function toFruitSpot(spot: CatalogSpot): FruitSpot {
  return {
    id: spot.id,
    speciesId: spot.speciesId,
    speciesName: spot.speciesName,
    label: spot.label,
    coords: spot.coords,
    visibility: spot.visibility,
    observedAt: spot.observedAt,
    notes: spot.notes,
    continent: spot.continent,
    country: spot.country,
  };
}

export function KarteView() {
  const params = useSearchParams();
  const focusSpecies = params.get("species");

  const [search, setSearch] = useState<SearchState>(emptySearchState());
  const [scope, setScope] = useState<FoodScope>("fruits");
  const [spots, setSpots] = useState<FruitSpot[]>([]);
  const [total, setTotal] = useState(0);
  const [source, setSource] = useState<"supabase" | "demo">("demo");
  const [fruitsCount, setFruitsCount] = useState<number | null>(null);
  const [allCount, setAllCount] = useState<number | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const load = useCallback(
    (nextSearch: SearchState, nextScope: FoodScope) => {
      startTransition(async () => {
        setError(null);
        try {
          const result = await fetchCatalogSpots({
            scope: nextScope,
            search: nextSearch,
            speciesId: focusSpecies,
            pageSize: 120,
          });
          const mapped = result.spots.map(toFruitSpot);
          setSpots(mapped);
          setTotal(result.total);
          setSource(result.source);
        } catch (err) {
          setError(err instanceof Error ? err.message : "Spots laden fehlgeschlagen");
          setSpots([]);
          setTotal(0);
        }
      });
    },
    [focusSpecies],
  );

  useEffect(() => {
    fetchScopeCounts()
      .then((c) => {
        setFruitsCount(c.fruits);
        setAllCount(c.all);
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    const handle = window.setTimeout(() => load(search, scope), 220);
    return () => window.clearTimeout(handle);
  }, [search, scope, load]);

  const clusters = useMemo(() => clusterSpots(spots), [spots]);

  useEffect(() => {
    if (spots.length === 0) {
      setSelectedId(null);
      return;
    }
    if (!selectedId || !spots.some((s) => s.id === selectedId)) {
      setSelectedId(spots[0].id);
    }
  }, [spots, selectedId]);

  const selected = spots.find((s) => s.id === selectedId);

  return (
    <>
      <div className={styles.toolbar}>
        <BookTransitLinks speciesId={selected?.speciesId ?? focusSpecies} />
        {focusSpecies && (
          <p className={styles.focusNote}>
            Fokus Art: {selected?.speciesName ?? focusSpecies}
          </p>
        )}
      </div>

      <div className={styles.scopeRow}>
        <FoodScopeToggle
          value={scope}
          onChange={setScope}
          fruitsCount={fruitsCount}
          allCount={allCount}
          disabled={pending}
        />
        <p className={styles.sourceNote}>
          {formatCount(total)} Spots · Quelle:{" "}
          {source === "supabase" ? "Supabase Live" : "Demo-Fallback"}
          {pending ? " · lädt …" : ""}
        </p>
      </div>

      {error && <p className={styles.empty}>{error}</p>}

      <div className={styles.layout}>
        <div className={styles.mapColumn}>
          <MapCanvas
            spots={spots}
            clusters={clusters}
            selectedId={selectedId}
            onSelect={setSelectedId}
          />
          <p className={styles.mapHint}>
            {formatCount(spots.length)} Spot{spots.length === 1 ? "" : "s"} ·{" "}
            {clusters.length} Cluster — Regionen aus species_regions
          </p>
          <ProHint feature="Unbegrenzte Spot-Historie und Offline-Karten" compact />
        </div>
        <SpotPanel
          spots={spots}
          selectedId={selectedId}
          onSelect={setSelectedId}
        />
      </div>

      <div className={styles.filters}>
        <SearchFilters
          title="Karten- & Spot-Filter"
          showProGates
          showSchemaHints
          onChange={setSearch}
        />
      </div>
    </>
  );
}
