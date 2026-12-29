"use client";

import { useEffect, useState } from "react";
import {
  fruitMediaDisplayUrl,
  fruitPlateCredit,
  isLikelyFruitPhoto,
  pickFruitPlate,
} from "@/lib/fruit-media";
import type { SpeciesMedia } from "@/lib/species";
import { PhotoPlaceholder } from "./PhotoPlaceholder";
import styles from "./ArtSteckbrief.module.css";

type FruitPlateProps = {
  media: SpeciesMedia[];
  scientificName: string;
  family?: string | null;
  genus?: string | null;
  callout?: string | null;
  priority?: boolean;
  fruitLikelyLabel?: string;
  fruitWeakLabel?: string;
};

export function FruitPlate({
  media,
  scientificName,
  family,
  genus,
  callout,
  priority = false,
  fruitLikelyLabel = "Frucht-Foto wahrscheinlich",
  fruitWeakLabel = "Foto prüfen",
}: FruitPlateProps) {
  const plate = pickFruitPlate(media);
  const previewUrl = fruitMediaDisplayUrl(plate?.url, "medium") ?? plate?.url ?? "";
  const [src, setSrc] = useState(previewUrl);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setSrc(previewUrl);
    setFailed(false);
  }, [previewUrl, plate?.url]);

  if (!plate || failed) {
    return (
      <figure className={styles.plate}>
        <div className={styles.plateFrame}>
          <PhotoPlaceholder
            scientificName={scientificName}
            family={family}
            genus={genus}
          />
        </div>
        {callout ? <PlateCallout text={callout} /> : null}
      </figure>
    );
  }

  const credit = fruitPlateCredit(plate);
  const likely = isLikelyFruitPhoto(plate);

  return (
    <figure className={styles.plate}>
      <div className={styles.plateFrame}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          className={styles.plateImg}
          src={src || plate.url}
          alt={plate.alt_text || plate.caption || scientificName}
          loading={priority ? "eager" : "lazy"}
          decoding="async"
          fetchPriority={priority ? "high" : "low"}
          onError={() => {
            if (plate.url && src !== plate.url) {
              setSrc(plate.url);
              return;
            }
            setFailed(true);
          }}
        />
      </div>
      {callout ? <PlateCallout text={callout} /> : null}
      <figcaption className={styles.plateCaption}>
        {credit}
        <span className={likely ? styles.plateFruitBadge : styles.plateWeakBadge}>
          {likely ? fruitLikelyLabel : fruitWeakLabel}
        </span>
        {plate.needs_review ? (
          <span className={styles.plateReview}>Beleg prüfen</span>
        ) : null}
      </figcaption>
    </figure>
  );
}

function PlateCallout({ text }: { text: string }) {
  return (
    <p className={styles.plateCallout}>
      <svg className={styles.plateCalloutArrow} viewBox="0 0 28 16" aria-hidden>
        <path d="M27 8H6" />
        <path d="M11 3.2 5.4 8 11 12.8" />
      </svg>
      <span>{text}</span>
    </p>
  );
}
