"use client";

import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { SearchFilters } from "@/components/search-filters";
import { ProHint } from "@/components/ProHint";
import { BookTransitLinks } from "@/components/BookTransitLinks";
import { emptySearchState, type SearchState } from "@/lib/filters";
import { getSteckbriefById } from "@/lib/species";
import {
  DEMO_SPOTS,
  clusterSpots,
  filterSpots,
  type FruitSpot,
} from "@/lib/spots";
import { MapCanvas } from "./MapCanvas";
import { SpotPanel } from "./SpotPanel";
import styles from "./karte.module.css";

export function KarteView() {
  const params = useSearchParams();
  const focusSpecies = params.get("species");
  const focusSteckbrief = focusSpecies ? getSteckbriefById(focusSpecies) : undefined;

  const [search, setSearch] = useState<SearchState>(emptySearchState);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    let spots = filterSpots(DEMO_SPOTS, search);
    if (focusSpecies) {
      spots = spots.filter((s) => s.speciesId === focusSpecies);
    }
    return spots;
  }, [search, focusSpecies]);

  const clusters = useMemo(() => clusterSpots(filtered), [filtered]);

  useEffect(() => {
    if (filtered.length === 0) {
      setSelectedId(null);
      return;
    }
    if (!selectedId || !filtered.some((s) => s.id === selectedId)) {
      setSelectedId(filtered[0].id);
    }
  }, [filtered, selectedId]);

  function handleSelect(spotId: string) {
    setSelectedId(spotId);
  }

  const selected: FruitSpot | undefined = filtered.find((s) => s.id === selectedId);
  const focusLabel =
    focusSteckbrief?.species.scientific_name ??
    focusSteckbrief?.vernacular_names.find((n) => n.is_preferred)?.name ??
    focusSpecies;

  return (
    <>
      <div className={styles.toolbar}>
        <BookTransitLinks speciesId={selected?.speciesId ?? focusSpecies} />
        {focusSpecies && (
          <p className={styles.focusNote}>Fokus Art: {focusLabel}</p>
        )}
      </div>

      <div className={styles.layout}>
        <div className={styles.mapColumn}>
          <MapCanvas
            spots={filtered}
            clusters={clusters}
            selectedId={selectedId}
            onSelect={handleSelect}
          />
          <p className={styles.mapHint}>
            {filtered.length} Spot{filtered.length === 1 ? "" : "s"} ·{" "}
            {clusters.length} Cluster — Logik analog FloraSpotter
          </p>
          <ProHint feature="Unbegrenzte Spot-Historie und Offline-Karten" compact />
        </div>
        <SpotPanel
          spots={filtered}
          selectedId={selectedId}
          onSelect={handleSelect}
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
