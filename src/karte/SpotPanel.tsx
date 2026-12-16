import { SpeciesTransitLinks } from "@/components/SpeciesTransitLinks";
import { getSteckbriefById } from "@/lib/species";
import type { FruitSpot } from "@/lib/spots";
import styles from "./karte.module.css";

type SpotPanelProps = {
  spots: FruitSpot[];
  selectedId: string | null;
  onSelect: (id: string) => void;
};

export function SpotPanel({ spots, selectedId, onSelect }: SpotPanelProps) {
  const selected = spots.find((s) => s.id === selectedId) ?? spots[0] ?? null;
  const steckbrief = selected?.speciesId
    ? getSteckbriefById(selected.speciesId)
    : undefined;

  return (
    <aside className={styles.panel}>
      <h2 className={styles.panelTitle}>Spots ({spots.length})</h2>
      {spots.length === 0 ? (
        <p className={styles.empty}>Keine Spots für die aktuellen Filter.</p>
      ) : (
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
                  {spot.country ? ` · ${spot.country}` : ""}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {selected && (
        <div className={styles.detail}>
          <h3 className={styles.detailTitle}>{selected.label}</h3>
          <p className={styles.detailMeta}>
            {selected.coords.lat.toFixed(2)}, {selected.coords.lng.toFixed(2)} ·{" "}
            {selected.observedAt}
          </p>
          {selected.notes && <p className={styles.detailNotes}>{selected.notes}</p>}
          {steckbrief && (
            <p className={styles.detailMeta}>
              {steckbrief.family.scientific_name} · {steckbrief.genus.scientific_name}
            </p>
          )}
          {selected.speciesId && (
            <SpeciesTransitLinks
              speciesId={selected.speciesId}
              genusName={steckbrief?.genus.scientific_name}
              showMap={false}
            />
          )}
        </div>
      )}
    </aside>
  );
}
