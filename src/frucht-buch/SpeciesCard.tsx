"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { MISSING_TRAIT_LABELS, type MissingTrait } from "@/lib/data-tiers";
import { TASTE_LABELS } from "@/lib/species";
import { BOOK_EDGE_GREEN } from "@/lib/book-curation";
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
  photoFullUrl?: string | null;
  photoLicense?: string | null;
  photoAttribution?: string | null;
  photoNeedsReview?: boolean;
  tastes?: string[];
  freshRating?: number | null;
  processedRating?: number | null;
  groupColorHex?: string | null;
  isBookmarkedDogEar?: boolean;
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
  photoFullUrl,
  photoLicense,
  photoAttribution,
  photoNeedsReview,
  tastes,
  freshRating,
  processedRating,
  groupColorHex,
  isBookmarkedDogEar,
}: SpeciesCardData) {
  const missingColor = missingTraits?.includes("color");
  const missingPhoto = missingTraits?.includes("photo");
  const [photoSrc, setPhotoSrc] = useState(photoUrl ?? "");
  const [photoFailed, setPhotoFailed] = useState(false);
  useEffect(() => {
    setPhotoSrc(photoUrl ?? "");
    setPhotoFailed(false);
  }, [photoUrl, id]);
  const showPhoto = Boolean(photoSrc) && !photoFailed;
  const credit = [photoAttribution, photoLicense].filter(Boolean).join(" · ");
  const tasteBadges = (tastes ?? []).slice(0, 3).map((taste) => TASTE_LABELS[taste] ?? taste);
  const edge = groupColorHex?.trim() || BOOK_EDGE_GREEN;

  return (
    <article className={styles.card} style={{ borderLeft: `6px solid ${edge}` }}>
      {isBookmarkedDogEar ? <span className={styles.dogEar} aria-hidden /> : null}
      <div className={styles.cardBody}>
        <div className={styles.cardPlate}>
          {showPhoto ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              className={styles.cardPhoto}
              src={photoSrc}
              alt={scientificName}
              loading="lazy"
              decoding="async"
              onError={() => {
                if (photoFullUrl && photoSrc !== photoFullUrl) {
                  setPhotoSrc(photoFullUrl);
                  return;
                }
                setPhotoFailed(true);
              }}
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
            {freshRating ? ` · Frisch ${freshRating}/5` : ""}
            {processedRating ? ` · Verarbeitung ${processedRating}/5` : ""}
            {tasteBadges.length ? ` · ${tasteBadges.join(", ")}` : ""}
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
