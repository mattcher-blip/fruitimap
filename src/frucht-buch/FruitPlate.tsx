"use client";

import { useEffect, useState } from "react";
import {
  fruitMediaDisplayUrl,
  fruitPlateCredit,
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
  priority?: boolean;
};

export function FruitPlate({
  media,
  scientificName,
  family,
  genus,
  priority = false,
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
      </figure>
    );
  }

  const credit = fruitPlateCredit(plate);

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
      {credit ? <figcaption className={styles.plateCaption}>{credit}</figcaption> : null}
    </figure>
  );
}
