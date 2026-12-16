"use client";

import type { CSSProperties } from "react";
import type { FruitSpot, SpotCluster } from "@/lib/spots";
import { SpotMarker } from "./SpotMarker";
import styles from "./karte.module.css";

type MapCanvasProps = {
  spots: FruitSpot[];
  clusters: SpotCluster[];
  selectedId: string | null;
  onSelect: (spotId: string) => void;
};

/**
 * Platzhalter-Karte (FloraSpotter-Logik: Spots + Cluster).
 * Später durch MapLibre/Leaflet ersetzen — Spot-API bleibt gleich.
 */
export function MapCanvas({ spots, clusters, selectedId, onSelect }: MapCanvasProps) {
  return (
    <div className={styles.canvas} role="img" aria-label="Frucht-Karte mit Fundspots">
      <div className={styles.gridOverlay} aria-hidden="true" />
      {clusters.map((cluster) => {
        if (cluster.count === 1) {
          const spot = spots.find((s) => s.id === cluster.spotIds[0]);
          if (!spot) return null;
          return (
            <SpotMarker
              key={cluster.id}
              spot={spot}
              selected={selectedId === spot.id}
              onSelect={onSelect}
              style={project(spot.coords.lat, spot.coords.lng)}
            />
          );
        }
        return (
          <button
            key={cluster.id}
            type="button"
            className={styles.cluster}
            style={project(cluster.coords.lat, cluster.coords.lng)}
            onClick={() => onSelect(cluster.spotIds[0])}
            aria-label={`${cluster.count} Spots`}
          >
            {cluster.count}
          </button>
        );
      })}
    </div>
  );
}

/** Grobe Projektion Lat/Lng → Prozentposition auf der Demo-Fläche (Europa-fokussiert). */
function project(lat: number, lng: number): CSSProperties {
  const top = `${Math.min(92, Math.max(8, ((55 - lat) / 20) * 100))}%`;
  const left = `${Math.min(92, Math.max(8, ((lng + 10) / 40) * 100))}%`;
  return { top, left };
}
