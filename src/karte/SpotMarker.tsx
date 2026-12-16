"use client";

import type { CSSProperties } from "react";
import type { FruitSpot } from "@/lib/spots";
import styles from "./karte.module.css";

type SpotMarkerProps = {
  spot: FruitSpot;
  selected: boolean;
  onSelect: (id: string) => void;
  style: CSSProperties;
};

export function SpotMarker({ spot, selected, onSelect, style }: SpotMarkerProps) {
  return (
    <button
      type="button"
      className={selected ? `${styles.marker} ${styles.markerSelected}` : styles.marker}
      style={style}
      title={spot.label}
      aria-pressed={selected}
      onClick={() => onSelect(spot.id)}
    >
      <span className={styles.markerDot} />
      <span className={styles.markerLabel}>{spot.speciesName.split(" ")[0]}</span>
    </button>
  );
}
