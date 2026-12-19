"use client";

import { useState } from "react";
import { fruitPlateCredit, pickFruitPlate } from "@/lib/fruit-media";
import type { SpeciesMedia } from "@/lib/species";
import styles from "./ArtSteckbrief.module.css";

type FruitPlateProps = {
  media: SpeciesMedia[];
  scientificName: string;
};

function BotanicalFallback({ scientificName }: { scientificName: string }) {
  return (
    <div className={styles.fallback} role="img" aria-label={`Kein Foto für ${scientificName}`}>
      <svg viewBox="0 0 160 160" className={styles.fallbackArt} aria-hidden>
        <ellipse className={styles.fallbackGlow} cx="80" cy="132" rx="38" ry="8" />
        <path
          className={styles.fallbackFruit}
          d="M80 28c18 22 34 34 34 58 0 22-15 38-34 38S46 108 46 86c0-24 16-36 34-58Z"
        />
        <path className={styles.fallbackVein} d="M80 42c0 28 0 52 0 78" />
        <path
          className={styles.fallbackVeinSoft}
          d="M80 70c-14 4-24 14-28 26M80 82c14 4 24 12 28 24"
        />
        <path
          className={styles.fallbackLeaf}
          d="M80 28c8-10 18-14 28-12-8 8-12 16-12 24"
        />
      </svg>
      <p className={styles.fallbackLabel}>Botanischer Fallback · Foto-Slot</p>
    </div>
  );
}

export function FruitPlate({ media, scientificName }: FruitPlateProps) {
  const plate = pickFruitPlate(media);
  const [failed, setFailed] = useState(false);

  if (!plate || failed) {
    return <BotanicalFallback scientificName={scientificName} />;
  }

  const credit = fruitPlateCredit(plate);

  return (
    <figure className={styles.plate}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        className={styles.plateImg}
        src={plate.url}
        alt={plate.caption || scientificName}
        onError={() => setFailed(true)}
      />
      {(credit || plate.needs_review) && (
        <figcaption className={styles.plateCaption}>
          {credit}
          {plate.needs_review ? (
            <span className={styles.plateReview}>Beleg prüfen</span>
          ) : null}
        </figcaption>
      )}
    </figure>
  );
}
