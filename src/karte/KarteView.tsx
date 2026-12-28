"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useSearchParams } from "next/navigation";
import { readMapFromBook } from "@/frucht-buch/book-storage";
import { useAppLocale } from "@/lib/use-app-locale";
import { useCatalogSession } from "@/components/CatalogSession";
import { fetchCatalogSearch, fetchCatalogSpots, fetchScopeCounts } from "@/lib/catalog/client";
import { formatCount, parseFoodScope, type FoodScope } from "@/lib/catalog/scope";
import type { CatalogSpot } from "@/lib/catalog/types";
import {
  emptySearchState,
  type FilterKey,
  type FilterValue,
  type SearchState,
} from "@/lib/filters";
import type { FruitSpot } from "@/lib/spots";
import { FilterAccordion } from "./FilterAccordion";
import { FilterWheel } from "./FilterWheel";
import {
  PREFILTER_DIMS,
  wheelCategoryById,
  type ActiveFilterChip,
  type WheelMainId,
} from "./filter-wheel-config";
import { SpotDetailModal } from "./SpotDetailModal";
import { SpotListView } from "./SpotListView";
import { ViewModeAccordion, type MapViewMode } from "./ViewModeAccordion";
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
  const session = useCatalogSession();
  const focusSpecies = params.get("species") || session.activeSpeciesId;
  const headerQuery = params.get("q") ?? "";
  const fromBook = params.get("from") === "book";
  const appLocale = useAppLocale();
  const language = session.stream.language || appLocale;

  const [search, setSearch] = useState<SearchState>(() => ({
    ...emptySearchState(),
    query: headerQuery,
  }));
  const [scope, setScope] = useState<FoodScope>("fruits");
  const [bookHydrated, setBookHydrated] = useState(false);
  const [spots, setSpots] = useState<FruitSpot[]>([]);
  const [total, setTotal] = useState(0);
  const [source, setSource] = useState<"supabase" | "demo">("demo");
  const [fruitsCount, setFruitsCount] = useState<number | null>(5305);
  const [allCount, setAllCount] = useState<number | null>(23801);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [dimension, setDimension] = useState<WheelMainId>("color");
  const [filterOpen, setFilterOpen] = useState(false);
  const [viewOpen, setViewOpen] = useState(false);
  const [viewMode, setViewMode] = useState<MapViewMode>("map");
  const [chips, setChips] = useState<ActiveFilterChip[]>([]);
  const [activeFineId, setActiveFineId] = useState<string | null>(null);
  const [flyNonce, setFlyNonce] = useState(0);
  const [returnToList, setReturnToList] = useState(false);
  const [detailOpen, setDetailOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const loadSeqRef = useRef(0);
  const [isDesktop, setIsDesktop] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(min-width: 900px)");
    const sync = () => setIsDesktop(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    if (!session.hydrated) return;
    setScope(session.stream.scope);
    setSearch({
      ...session.effectiveSearch,
      query: session.effectiveSearch.query || headerQuery,
    });
    if (fromBook) {
      const payload = readMapFromBook();
      if (payload) {
        setScope(parseFoodScope(payload.scope));
        setSearch({
          ...emptySearchState(),
          ...payload.search,
          query: payload.search.query || headerQuery,
        });
      }
    }
    setBookHydrated(true);
  }, [fromBook, headerQuery, session.hydrated, session.stream.scope, session.effectiveSearch]);

  useEffect(() => {
    if (fromBook) return;
    setSearch((prev) =>
      prev.query === headerQuery ? prev : { ...prev, query: headerQuery },
    );
  }, [headerQuery, fromBook]);

  const load = useCallback(
    (nextSearch: SearchState, nextScope: FoodScope) => {
      const seq = ++loadSeqRef.current;
      startTransition(async () => {
        setError(null);
        try {
          const catalog = await fetchCatalogSearch({
            scope: nextScope,
            search: nextSearch,
            page: 1,
            pageSize: 120,
            language,
          });
          if (seq !== loadSeqRef.current) return;
          const speciesId =
            focusSpecies ||
            (catalog.items.length === 1 ? catalog.items[0].id : null);

          const result = await fetchCatalogSpots({
            scope: nextScope,
            search: nextSearch,
            speciesId,
            pageSize: 160,
          });
          if (seq !== loadSeqRef.current) return;

          const allowed = new Set(catalog.items.map((i) => i.id));
          let mapped = result.spots.map(toFruitSpot);
          if (!focusSpecies && catalog.items.length > 0 && catalog.items.length < 120) {
            mapped = mapped.filter((s) => s.speciesId && allowed.has(s.speciesId));
          }

          setSpots(mapped);
          setTotal(catalog.total);
          setSource(result.source);
        } catch (err) {
          if (seq !== loadSeqRef.current) return;
          setError(err instanceof Error ? err.message : "Spots laden fehlgeschlagen");
          setSpots([]);
          setTotal(0);
        }
      });
    },
    [focusSpecies, language],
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
    if (!bookHydrated) return;
    const handle = window.setTimeout(() => load(search, scope), 180);
    return () => window.clearTimeout(handle);
  }, [search, scope, load, bookHydrated]);

  useEffect(() => {
    if (spots.length === 0) {
      setSelectedId(null);
      setDetailOpen(false);
      return;
    }
    if (focusSpecies) {
      const match = spots.find((spot) => spot.speciesId === focusSpecies);
      if (match) {
        setSelectedId(match.id);
        setFlyNonce((n) => n + 1);
        return;
      }
    }
    if (!selectedId || !spots.some((s) => s.id === selectedId)) {
      setSelectedId(spots[0].id);
      setDetailOpen(false);
    }
  }, [spots, selectedId, focusSpecies]);

  const selected = useMemo(
    () => spots.find((s) => s.id === selectedId),
    [spots, selectedId],
  );

  const categoryChip = useMemo(
    () => chips.find((c) => c.categoryId === dimension) ?? null,
    [chips, dimension],
  );

  function selectDimension(id: WheelMainId) {
    setDimension(id);
    setFilterOpen(false);
    /* Kategoriewechsel: alten Rad-Filter verwerfen — neuer greift erst nach Nutzerwahl */
    setActiveFineId(null);
    setChips([]);
    setSearch((prev) => {
      const next = { ...prev.filters };
      for (const dim of PREFILTER_DIMS) {
        delete next[dim.filterKey];
      }
      return { ...prev, filters: next };
    });
  }

  function applyWheelFilter(payload: {
    category: WheelMainId;
    filterKey: FilterKey;
    value: FilterValue;
    fineId: string;
    label: string;
  }) {
    const cat = wheelCategoryById(payload.category);
    const chip: ActiveFilterChip = {
      id: `${payload.category}:${payload.fineId}`,
      categoryId: payload.category,
      filterKey: payload.filterKey,
      fineId: payload.fineId,
      label: `${cat.label}: ${payload.label}`,
    };
    setActiveFineId(payload.fineId);
    setChips((prev) => {
      const without = prev.filter((c) => c.categoryId !== payload.category);
      return [...without, chip];
    });
    setSearch((prev) => ({
      ...prev,
      filters: {
        ...prev.filters,
        [payload.filterKey]: payload.value,
      },
    }));
  }

  function changeViewMode(mode: MapViewMode) {
    setViewMode(mode);
    setViewOpen(false);
    if (mode === "map") setReturnToList(false);
  }

  function showOnMap(id: string) {
    setSelectedId(id);
    setReturnToList(true);
    setViewMode("map");
    setViewOpen(false);
    setDetailOpen(false);
    setFlyNonce((n) => n + 1);
  }

  function selectFromMap(id: string) {
    setSelectedId(id);
    setDetailOpen(true);
    const spot = spots.find((item) => item.id === id);
    if (spot?.speciesId) session.setActiveSpeciesId(spot.speciesId);
  }

  function selectFromList(id: string) {
    setSelectedId(id);
    const spot = spots.find((item) => item.id === id);
    if (spot?.speciesId) session.setActiveSpeciesId(spot.speciesId);
  }

  function backToWorld() {
    setReturnToList(false);
    setViewMode("map");
    setFlyNonce(0);
  }

  const listOpen = viewMode === "list";

  return (
    <div className={styles.spotterShell}>
      <div className={styles.mapStage}>
        <FruitMap
          spots={spots}
          selectedId={selectedId}
          onSelect={selectFromMap}
          flyNonce={flyNonce}
        />

        <div className={styles.mapChrome}>
          <div className={styles.chromeTop}>
            <div className={styles.chromeColumns}>
              <div className={styles.chromeLeft}>
                <p className={styles.chromeTitle}>Suche Früchte nach:</p>
                <FilterAccordion
                  open={filterOpen}
                  onOpenChange={setFilterOpen}
                  selectedDimension={dimension}
                  onSelectDimension={selectDimension}
                />
                {error && <p className={styles.empty}>{error}</p>}
              </div>
              <div className={styles.chromeRight}>
                <ViewModeAccordion
                  open={viewOpen}
                  onOpenChange={setViewOpen}
                  mode={viewMode}
                  onModeChange={changeViewMode}
                  scope={scope}
                  onScopeChange={setScope}
                  fruitsCount={fruitsCount}
                  allCount={allCount}
                  scopeDisabled={pending}
                />
                <p className={styles.hitPill}>
                  {formatCount(total)} Treffer · {formatCount(spots.length)} Spots ·{" "}
                  {source === "supabase" ? "Live" : "Demo"}
                  {pending ? " · lädt …" : ""}
                </p>
                {returnToList && viewMode === "map" && (
                  <div className={styles.mapJumpBtns}>
                    <button
                      type="button"
                      className={styles.jumpBtn}
                      onClick={() => setViewMode("list")}
                    >
                      Zurück zur Übersicht
                    </button>
                    <button
                      type="button"
                      className={styles.jumpBtnWorld}
                      onClick={backToWorld}
                    >
                      Weltkarte
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>

          {detailOpen && viewMode === "map" && (
            <SpotDetailModal
              spot={selected ?? null}
              onClose={() => setDetailOpen(false)}
            />
          )}

          {isDesktop && (
            <SpotListView
              open={listOpen}
              floating
              spots={spots}
              selectedId={selectedId}
              totalCatalog={total}
              source={source}
              pending={pending}
              onClose={() => changeViewMode("map")}
              onSelect={selectFromList}
              onShowOnMap={showOnMap}
            />
          )}

          <div className={styles.wheelDock}>
            <FilterWheel
              categoryId={dimension}
              activeFineId={categoryChip?.fineId ?? activeFineId}
              onSelectFine={applyWheelFilter}
            />
          </div>
        </div>
      </div>

      {!isDesktop && (
        <SpotListView
          open={listOpen}
          spots={spots}
          selectedId={selectedId}
          totalCatalog={total}
          source={source}
          pending={pending}
          onClose={() => changeViewMode("map")}
          onSelect={selectFromList}
          onShowOnMap={showOnMap}
        />
      )}
    </div>
  );
}
