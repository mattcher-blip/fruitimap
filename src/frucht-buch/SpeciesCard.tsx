import styles from "./frucht-buch.module.css";

export type SpeciesCardData = {
  scientificName: string;
  family?: string;
  genus?: string;
  summary?: string;
};

export function SpeciesCard({ scientificName, family, genus, summary }: SpeciesCardData) {
  return (
    <article className={styles.card}>
      <h3 className={styles.cardTitle}>{scientificName}</h3>
      <p className={styles.cardMeta}>
        {[family, genus].filter(Boolean).join(" · ") || "Taxonomie folgt"}
      </p>
      {summary && <p className={styles.cardSummary}>{summary}</p>}
    </article>
  );
}
