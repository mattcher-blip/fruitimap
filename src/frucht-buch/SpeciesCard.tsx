"use client";

import Link from "next/link";
import { useState } from "react";
import { MISSING_TRAIT_LABELS, type MissingTrait } from "@/lib/data-tiers";
import { PhotoPlaceholder } from "./PhotoPlaceholder";
import styles from "./frucht-buch.module.css";

export type SpeciesCardData = {
  id: string;
  scientificName: string;
  family?: string;
  genus?: string;
  vernacularName?: string;
  summary?: string;
  dataTier?: 1 | 2;
  reviewStatus?: "reviewed" | "needs_review";
  missingTraits?: MissingTrait[];
  matchKind?: "exact" | "unreviewed";
  photoUrl?: string | null;
  photoLicense?: string | null;
  photoAttribution?: string | null;
  photoNeedsReview?: boolean;
};

export function SpeciesCard({
  id,
  scientificName,
  family,
  genus,
  vernacularName,
  summary,
  dataTier,
  reviewStatus,
  missingTraits,
  matchKind,
  photoUrl,
  photoLicense,
  photoAttribution,
  photoNeedsReview,
}: SpeciesCardData) {
  const missingColor = missingTraits?.includes("color");
  const missingPhoto = missingTraits?.includes("photo");
  const [photoFailed, setPhotoFailed] = useState(false);
  const showPhoto = Boolean(photoUrl) && !photoFailed;
  const credit = [photoAttribution, photoLicense].filter(Boolean).join(" · ");

  return (
    <article className={styles.card}>
      <div className={styles.cardBody}>
        <div className={styles.cardPlate}>
          {showPhoto ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              className={styles.cardPhoto}
              src={photoUrl ?? ""}
              alt={scientificName}
              onError={() => setPhotoFailed(true)}
            />
          ) : (
            <PhotoPlaceholder
              scientificName={scientificName}
              family={family}
              genus={genus}
              variant="card"
            />
          )}
          {showPhoto && (credit || photoNeedsReview) && (
            <p className={styles.cardCredit}>
              {credit}
              {photoNeedsReview ? " · Beleg prüfen" : ""}
            </p>
          )}
        </div>
        <div className={styles.cardCopy}>
          <h3 className={styles.cardTitle}>
            <Link href={`/frucht-buch/${id}`}>{scientificName}</Link>
          </h3>
          {vernacularName && <p className={styles.cardVernacular}>{vernacularName}</p>}
          <p className={styles.cardMeta}>
            {[family, genus].filter(Boolean).join(" · ") || "Taxonomie folgt"}
          </p>
          <p className={styles.cardFlags}>
            {dataTier === 1 ? "Tier 1 · Top-Art" : "Tier 2 · Katalog"}
            {reviewStatus === "needs_review" ? " · Review" : ""}
            {matchKind === "unreviewed" ? " · Merkmal ungeprüft" : ""}
            {missingColor ? ` · ${MISSING_TRAIT_LABELS.color}` : ""}
            {missingPhoto ? ` · ${MISSING_TRAIT_LABELS.photo}` : ""}
          </p>
          {summary && <p className={styles.cardSummary}>{summary}</p>}
          <Link href={`/frucht-buch/${id}`} className={styles.cardLink}>
            Steckbrief öffnen
          </Link>
        </div>
      </div>
    </article>
  );
}
