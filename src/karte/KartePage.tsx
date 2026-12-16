"use client";

import { useMemo, useState } from "react";
import { SearchFilters } from "@/components/SearchFilters";
import { ProHint } from "@/components/ProHint";
import { DEMO_SPOTS, clusterSpots } from "@/lib/spots";
import { MapCanvas } from "./MapCanvas";
import { SpotPanel } from "./SpotPanel";
import styles from "./karte.module.css";

export function KartePage() {
  const [selectedId, setSelectedId] = useState<string | null>(DEMO_SPOTS[0]?.id ?? null);
  const clusters = useMemo(() => clusterSpots(DEMO_SPOTS), []);

  return (
    <main className={styles.page}>
      <header className={styles.intro}>
        <h1 className={styles.title}>Karte</h1>
        <p className={styles.lead}>
          Fundspots und Verbreitung — Spot-Logik analog FloraSpotter, bereit für Live-Daten.
        </p>
      </header>

      <div className={styles.layout}>
        <div className={styles.mapColumn}>
          <MapCanvas
            spots={DEMO_SPOTS}
            clusters={clusters}
            selectedId={selectedId}
            onSelect={setSelectedId}
          />
          <ProHint feature="Unbegrenzte Spot-Historie und Offline-Karten" compact />
        </div>
        <SpotPanel spots={DEMO_SPOTS} selectedId={selectedId} onSelect={setSelectedId} />
      </div>

      <div className={styles.filters}>
        <SearchFilters title="Kartenfilter" />
      </div>
    </main>
  );
}
