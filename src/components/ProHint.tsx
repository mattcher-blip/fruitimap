import styles from "./ProHint.module.css";

type ProHintProps = {
  feature?: string;
  compact?: boolean;
};

export function ProHint({ feature, compact = false }: ProHintProps) {
  return (
    <aside
      className={compact ? `${styles.hint} ${styles.compact}` : styles.hint}
      aria-label="Pro-Hinweis"
    >
      <span className={styles.badge}>Pro</span>
      <p className={styles.text}>
        {feature
          ? `${feature} ist Teil von Fruitimap Pro.`
          : "Erweiterte Filter und Spot-Historie sind Teil von Fruitimap Pro."}{" "}
        <button type="button" className={styles.link} disabled>
          Bald verfügbar
        </button>
      </p>
    </aside>
  );
}
