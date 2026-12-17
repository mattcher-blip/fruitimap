"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import { useSearchParams } from "next/navigation";
import { FoodScopeToggle } from "@/components/FoodScopeToggle";
import { BookTransitLinks } from "@/components/BookTransitLinks";
import { fetchCatalogSearch, fetchCatalogSpots, fetchScopeCounts } from "@/lib/catalog/client";
import { formatCount, type FoodScope } from "@/lib/catalog/scope";
import type { CatalogSpot } from "@/lib/catalog/types";
import {
  emptySearchState,
  type FilterKey,
  type FilterValue,
  type SearchState,
} from "@/lib/filters";
import type { FruitSpot } from "@/lib/spots";
import { FilterWheel } from "./FilterWheel";
import type { WheelMainId } from "./filter-wheel-config";
import { SpotPanel } from "./SpotPanel";
import styles from "./karte.module.css";

const FruitMap = dynamic(
  () => import("./FruitMap").then((m) => m.FruitMap),
  {
    ssr: false,
    loading: () => <div className={styles.mapLoading}>Karte wird geladen …</div>,
  },
);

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
  const [fruitsCount, setFruitsCount] = useState<number | null>(5305);
  const [allCount, setAllCount] = useState<number | null>(23801);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [activeFineId, setActiveFineId] = useState<string | null>(null);
  const [activeFilterLabel, setActiveFilterLabel] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const load = useCallback(
    (nextSearch: SearchState, nextScope: FoodScope) => {
      startTransition(async () => {
        setError(null);
        try {
          // Zuerst Katalog-Filter serverseitig (echte Treffer), dann Spots dazu
          const catalog = await fetchCatalogSearch({
            scope: nextScope,
            search: nextSearch,
            page: 1,
            pageSize: 120,
          });
          const speciesId =
            focusSpecies ||
            (catalog.items.length === 1 ? catalog.items[0].id : null);

          const result = await fetchCatalogSpots({
            scope: nextScope,
            search: nextSearch,
            speciesId,
            pageSize: 160,
          });

          // Wenn viele Katalogtreffer: Spots auf diese Species beschränken
          const allowed = new Set(catalog.items.map((i) => i.id));
          let mapped = result.spots.map(toFruitSpot);
          if (!focusSpecies && catalog.items.length > 0 && catalog.items.length < 120) {
            mapped = mapped.filter((s) => s.speciesId && allowed.has(s.speciesId));
          }

          setSpots(mapped);
          setTotal(catalog.total);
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
        if (c.source !== "error") {
          setFruitsCount(c.fruits || 5305);
          setAllCount(c.all || 23801);
        }
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    const handle = window.setTimeout(() => load(search, scope), 180);
    return () => window.clearTimeout(handle);
  }, [search, scope, load]);

  useEffect(() => {
    if (spots.length === 0) {
      setSelectedId(null);
      return;
    }
    if (!selectedId || !spots.some((s) => s.id === selectedId)) {
      setSelectedId(spots[0].id);
    }
  }, [spots, selectedId]);

  const selected = useMemo(
    () => spots.find((s) => s.id === selectedId),
    [spots, selectedId],
  );

  function applyWheelFilter(payload: {
    category: WheelMainId;
    filterKey: FilterKey;
    value: FilterValue;
    fineId: string;
    label: string;
  }) {
    setActiveFineId(payload.fineId);
    setActiveFilterLabel(`${payload.category}: ${payload.label}`);
    setSearch((prev) => ({
      query: prev.query,
      filters: {
        ...prev.filters,
        [payload.filterKey]: payload.value,
      },
    }));
  }

  function clearWheelFilter(_category: WheelMainId, filterKey: FilterKey) {
    setActiveFineId(null);
    setActiveFilterLabel(null);
    setSearch((prev) => {
      const next = { ...prev.filters };
      delete next[filterKey];
      return { query: prev.query, filters: next };
    });
  }

  return (
    <div className={styles.spotterShell}>
      <div className={styles.mapStage}>
        <FruitMap
          spots={spots}
          selectedId={selectedId}
          onSelect={setSelectedId}
        />

        <div className={styles.mapChrome}>
          <div className={styles.chromeTop}>
            <div className={styles.chromeLeft}>
              <FoodScopeToggle
                value={scope}
                onChange={setScope}
                fruitsCount={fruitsCount}
                allCount={allCount}
                disabled={pending}
              />
              <p className={styles.sourceNote}>
                {formatCount(total)} Treffer · {formatCount(spots.length)} Spots ·{" "}
                {source === "supabase" ? "Live" : "Demo"}
                {pending ? " · lädt …" : ""}
              </p>
              {activeFilterLabel && (
                <p className={styles.activeFilter}>Aktiv: {activeFilterLabel}</p>
              )}
              {error && <p className={styles.empty}>{error}</p>}
            </div>
            <div className={styles.chromeRight}>
              <BookTransitLinks speciesId={selected?.speciesId ?? focusSpecies} />
            </div>
          </div>

          <aside className={styles.sidePanel}>
            <SpotPanel
              spots={spots}
              selectedId={selectedId}
              onSelect={setSelectedId}
            />
          </aside>

          <div className={styles.wheelDock}>
            <FilterWheel
              activeFineId={activeFineId}
              onSelectFine={applyWheelFilter}
              onClearCategory={clearWheelFilter}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
