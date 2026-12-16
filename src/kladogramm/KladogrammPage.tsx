import { SearchFilters } from "@/components/SearchFilters";
import { ProHint } from "@/components/ProHint";
import moduleStyles from "@/components/ModulePage.module.css";
import styles from "./kladogramm.module.css";

export function KladogrammPage() {
  return (
    <main className={moduleStyles.page}>
      <header className={moduleStyles.intro}>
        <h1 className={moduleStyles.title}>Kladogramm</h1>
        <p className={moduleStyles.lead}>
          Verwandtschaft über Familie und Gattung — Filter bereiten den Baum vor.
        </p>
      </header>

      <section className={styles.tree} aria-label="Kladogramm-Platzhalter">
        <div className={styles.node}>Angiospermae</div>
        <div className={styles.branch}>
          <div className={styles.node}>Rosaceae</div>
          <div className={styles.branch}>
            <div className={styles.leaf}>Malus</div>
            <div className={styles.leaf}>Pyrus</div>
          </div>
        </div>
        <div className={styles.branch}>
          <div className={styles.node}>Moraceae</div>
          <div className={styles.branch}>
            <div className={styles.leaf}>Ficus</div>
          </div>
        </div>
      </section>

      <ProHint feature="Interaktive Zoom-Bäume und Verwandten-Pfade" />

      <section className={moduleStyles.section}>
        <SearchFilters title="Taxonomie-Filter" />
      </section>
    </main>
  );
}
