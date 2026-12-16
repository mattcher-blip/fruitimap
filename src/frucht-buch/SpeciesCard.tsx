import Link from "next/link";
import styles from "./frucht-buch.module.css";

export type SpeciesCardData = {
  id: string;
  scientificName: string;
  family?: string;
  genus?: string;
  vernacularName?: string;
  summary?: string;
};

export function SpeciesCard({
  id,
  scientificName,
  family,
  genus,
  vernacularName,
  summary,
}: SpeciesCardData) {
  return (
    <article className={styles.card}>
      <h3 className={styles.cardTitle}>
        <Link href={`/frucht-buch/${id}`}>{scientificName}</Link>
      </h3>
      {vernacularName && <p className={styles.cardVernacular}>{vernacularName}</p>}
      <p className={styles.cardMeta}>
        {[family, genus].filter(Boolean).join(" · ") || "Taxonomie folgt"}
      </p>
      {summary && <p className={styles.cardSummary}>{summary}</p>}
      <Link href={`/frucht-buch/${id}`} className={styles.cardLink}>
        Steckbrief öffnen
      </Link>
    </article>
  );
}
