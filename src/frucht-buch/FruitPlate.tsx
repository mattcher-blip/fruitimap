"use client";

import { useState } from "react";
import type { SpeciesMedia } from "@/lib/species";
import styles from "./ArtSteckbrief.module.css";

type FruitPlateProps = {
  media: SpeciesMedia[];
  scientificName: string;
};

function isUsableImageUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function pickPlate(media: SpeciesMedia[]): SpeciesMedia | null {
  const usable = media.filter(
    (item) =>
      (item.media_type === "image" || item.media_type === "illustration") &&
      isUsableImageUrl(item.url),
  );
  return usable.find((item) => item.is_primary) ?? usable[0] ?? null;
}

function BotanicalFallback({ scientificName }: { scientificName: string }) {
  return (
    <div className={styles.fallback} role="img" aria-label={`Kein Foto für ${scientificName}`}>
      <svg viewBox="0 0 160 160" className={styles.fallbackArt} aria-hidden>
        <ellipse cx="80" cy="132" rx="38" ry="8" fill="rgba(47, 107, 58, 0.12)" />
        <path
          d="M80 28c18 22 34 34 34 58 0 22-15 38-34 38S46 108 46 86c0-24 16-36 34-58Z"
          fill="#d7e6d4"
          stroke="#2f6b3a"
          strokeWidth="1.6"
        />
        <path
          d="M80 42c0 28 0 52 0 78"
          stroke="#2f6b3a"
          strokeWidth="1.2"
          fill="none"
        />
        <path
          d="M80 70c-14 4-24 14-28 26M80 82c14 4 24 12 28 24"
          stroke="#3d7a48"
          strokeWidth="1.1"
          fill="none"
        />
        <path
          d="M80 28c8-10 18-14 28-12-8 8-12 16-12 24"
          fill="#7aa36a"
          stroke="#2f6b3a"
          strokeWidth="1.1"
        />
      </svg>
      <p className={styles.fallbackLabel}>Keine Abbildung hinterlegt · Foto fehlt</p>
    </div>
  );
}

export function FruitPlate({ media, scientificName }: FruitPlateProps) {
  const plate = pickPlate(media);
  const [failed, setFailed] = useState(false);

  if (!plate || failed) {
    return <BotanicalFallback scientificName={scientificName} />;
  }

  return (
    <figure className={styles.plate}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        className={styles.plateImg}
        src={plate.url}
        alt={plate.caption || scientificName}
        onError={() => setFailed(true)}
      />
      {(plate.caption || plate.attribution || plate.license) && (
        <figcaption className={styles.plateCaption}>
          {[plate.caption, plate.attribution, plate.license].filter(Boolean).join(" · ")}
        </figcaption>
      )}
    </figure>
  );
}
