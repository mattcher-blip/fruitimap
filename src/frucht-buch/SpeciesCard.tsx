import Link from "next/link";
import { MISSING_TRAIT_LABELS, type MissingTrait } from "@/lib/data-tiers";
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
}: SpeciesCardData) {
  const missingColor = missingTraits?.includes("color");
  const missingPhoto = missingTraits?.includes("photo");
  return (
    <article className={styles.card}>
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
    </article>
  );
}
