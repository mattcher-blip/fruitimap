"use client";

import Link from "next/link";
import { SpeciesTransitLinks } from "@/components/SpeciesTransitLinks";
import { getSteckbriefById } from "@/lib/species";
import type { FruitSpot } from "@/lib/spots";
import styles from "./SpotDetailModal.module.css";

type SpotDetailModalProps = {
  spot: FruitSpot | null;
  onClose: () => void;
  onShowOnMap?: (id: string) => void;
};

export function SpotDetailModal({
  spot,
  onClose,
  onShowOnMap,
}: SpotDetailModalProps) {
  if (!spot) return null;

  const steckbrief = spot.speciesId
    ? getSteckbriefById(spot.speciesId)
    : undefined;
  const genus = steckbrief?.genus.scientific_name;
  const speciesId = spot.speciesId;

  const kladoHref = speciesId
    ? genus
      ? `/kladogramm?genus=${encodeURIComponent(genus)}&species=${encodeURIComponent(speciesId)}`
      : `/kladogramm?species=${encodeURIComponent(speciesId)}`
    : "/kladogramm";
  const recipeHref = speciesId
    ? `/rezepte?species=${encodeURIComponent(speciesId)}`
    : "/rezepte";
  const pairHref = speciesId
    ? `/frucht-pairing?species=${encodeURIComponent(speciesId)}`
    : "/frucht-pairing";

  return (
    <div
      className={styles.scrim}
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className={styles.modal}
        role="dialog"
        aria-modal="true"
        aria-label={spot.label}
      >
        <header className={styles.header}>
          <div>
            <h3 className={styles.title}>{spot.label}</h3>
            <p className={styles.sub}>{spot.speciesName}</p>
          </div>
          <button
            type="button"
            className={styles.close}
            onClick={onClose}
            aria-label="Detail schließen"
          >
            ×
          </button>
        </header>

        <div className={styles.body}>
          <p>
            {spot.coords.lat.toFixed(3)}, {spot.coords.lng.toFixed(3)}
            {spot.country ? ` · ${spot.country}` : ""}
          </p>
          <p>Beobachtet: {spot.observedAt}</p>
          {spot.notes ? <p>{spot.notes}</p> : null}
          {steckbrief ? (
            <p>
              {steckbrief.family.scientific_name} ·{" "}
              {steckbrief.genus.scientific_name}
            </p>
          ) : null}

          {speciesId ? (
            <SpeciesTransitLinks
              speciesId={speciesId}
              genusName={genus}
              showMap={false}
              showRecipes={false}
              showPairing={false}
            />
          ) : null}

          {onShowOnMap ? (
            <button
              type="button"
              className={styles.primary}
              onClick={() => onShowOnMap(spot.id)}
            >
              Auf der Karte zeigen
            </button>
          ) : null}
        </div>

        <footer className={styles.actions}>
          <p className={styles.actionsLabel}>Zur Art öffnen</p>
          <div className={styles.actionRow}>
            <Link href={kladoHref} className={styles.action}>
              <span className={styles.actionIcon} aria-hidden>
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2">
                  <circle cx="6" cy="6" r="2" />
                  <circle cx="18" cy="6" r="2" />
                  <circle cx="12" cy="18" r="2" />
                  <path d="M8 7.5 11 16M16 7.5 13 16M8 6h8" />
                </svg>
              </span>
              Klado
            </Link>
            <Link href={recipeHref} className={styles.action}>
              <span className={styles.actionIcon} aria-hidden>
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2" />
                  <path d="M7 2v20" />
                  <path d="M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7" />
                </svg>
              </span>
              Rezept
            </Link>
            <Link href={pairHref} className={styles.action}>
              <span className={styles.actionIcon} aria-hidden>
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2">
                  <circle cx="8" cy="8" r="4" />
                  <circle cx="16" cy="16" r="4" />
                  <path d="M11 11 13 13" />
                </svg>
              </span>
              Pair
            </Link>
          </div>
        </footer>
      </div>
    </div>
  );
}
