import { SearchFilters } from "@/components/SearchFilters";
import { ProHint } from "@/components/ProHint";
import moduleStyles from "@/components/ModulePage.module.css";
import styles from "./frucht-pairing.module.css";

export function FruchtPairingPage() {
  return (
    <main className={moduleStyles.page}>
      <header className={moduleStyles.intro}>
        <h1 className={moduleStyles.title}>Frucht-Pairing</h1>
        <p className={moduleStyles.lead}>
          Kombinationen nach Geschmack, Säure und Verwendung — Filter und Pro-Hinweise bereit.
        </p>
      </header>

      <section className={styles.pair}>
        <div className={styles.slot}>
          <span className={styles.slotLabel}>Frucht A</span>
          <p className={moduleStyles.muted}>Art wählen …</p>
        </div>
        <div className={styles.plus} aria-hidden="true">
          +
        </div>
        <div className={styles.slot}>
          <span className={styles.slotLabel}>Frucht B</span>
          <p className={moduleStyles.muted}>Art wählen …</p>
        </div>
      </section>

      <ProHint feature="KI-gestützte Pairings und gespeicherte Sets" />

      <section className={moduleStyles.section}>
        <SearchFilters title="Pairing-Filter" />
      </section>
    </main>
  );
}
