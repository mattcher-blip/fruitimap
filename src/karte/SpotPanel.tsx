import type { FruitSpot } from "@/lib/spots";
import styles from "./karte.module.css";

type SpotPanelProps = {
  spots: FruitSpot[];
  selectedId: string | null;
  onSelect: (id: string) => void;
};

export function SpotPanel({ spots, selectedId, onSelect }: SpotPanelProps) {
  const selected = spots.find((s) => s.id === selectedId) ?? spots[0] ?? null;

  return (
    <aside className={styles.panel}>
      <h2 className={styles.panelTitle}>Spots</h2>
      <ul className={styles.spotList}>
        {spots.map((spot) => (
          <li key={spot.id}>
            <button
              type="button"
              className={
                selected?.id === spot.id
                  ? `${styles.spotItem} ${styles.spotItemActive}`
                  : styles.spotItem
              }
              onClick={() => onSelect(spot.id)}
            >
              <span className={styles.spotName}>{spot.label}</span>
              <span className={styles.spotMeta}>
                {spot.speciesName} · {spot.visibility}
              </span>
            </button>
          </li>
        ))}
      </ul>

      {selected && (
        <div className={styles.detail}>
          <h3 className={styles.detailTitle}>{selected.label}</h3>
          <p className={styles.detailMeta}>
            {selected.coords.lat.toFixed(2)}, {selected.coords.lng.toFixed(2)} ·{" "}
            {selected.observedAt}
          </p>
          {selected.notes && <p className={styles.detailNotes}>{selected.notes}</p>}
        </div>
      )}
    </aside>
  );
}
