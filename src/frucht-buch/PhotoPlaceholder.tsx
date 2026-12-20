import styles from "./PhotoPlaceholder.module.css";

type PhotoPlaceholderProps = {
  scientificName: string;
  family?: string | null;
  genus?: string | null;
  variant?: "leaf" | "card";
};

export function PhotoPlaceholder({
  scientificName,
  family,
  genus,
  variant = "leaf",
}: PhotoPlaceholderProps) {
  const taxonomy = [family, genus].filter(Boolean).join(" · ");

  return (
    <div
      className={variant === "card" ? `${styles.plate} ${styles.card}` : styles.plate}
      role="img"
      aria-label={`Foto folgt für ${scientificName}`}
    >
      <svg viewBox="0 0 160 160" className={styles.art} aria-hidden>
        <ellipse className={styles.glow} cx="80" cy="132" rx="38" ry="8" />
        <path
          className={styles.fruit}
          d="M80 28c18 22 34 34 34 58 0 22-15 38-34 38S46 108 46 86c0-24 16-36 34-58Z"
        />
        <path className={styles.vein} d="M80 42c0 28 0 52 0 78" />
        <path
          className={styles.veinSoft}
          d="M80 70c-14 4-24 14-28 26M80 82c14 4 24 12 28 24"
        />
        <path
          className={styles.leaf}
          d="M80 28c8-10 18-14 28-12-8 8-12 16-12 24"
        />
      </svg>
      {variant === "leaf" && taxonomy ? (
        <p className={styles.taxonomy}>{taxonomy}</p>
      ) : null}
      {variant === "card" && genus ? <p className={styles.cardGenus}>{genus}</p> : null}
      <p className={styles.hint}>Foto folgt · noch kein freies Foto</p>
    </div>
  );
}
