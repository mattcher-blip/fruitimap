import { SearchFilters } from "@/components/SearchFilters";
import { ProHint } from "@/components/ProHint";
import moduleStyles from "@/components/ModulePage.module.css";
import styles from "./scanner.module.css";

export function ScannerPage() {
  return (
    <main className={moduleStyles.page}>
      <header className={moduleStyles.intro}>
        <h1 className={moduleStyles.title}>Scanner</h1>
        <p className={moduleStyles.lead}>
          Foto oder Stichwort — Treffer gegen Frucht-Buch und Spot-Kontext vorbereiten.
        </p>
      </header>

      <section className={styles.stage} aria-label="Scan-Bereich">
        <div className={styles.viewfinder}>
          <p className={moduleStyles.muted}>Kameravorschau folgt. Platzhalter für Bild-Upload / Live-Scan.</p>
          <button type="button" className={styles.cta} disabled>
            Bild wählen
          </button>
        </div>
        <ProHint feature="Unbegrenzte Scans und Offline-Erkennung" />
      </section>

      <section className={moduleStyles.section}>
        <h2 className={moduleStyles.sectionTitle}>Trefferliste</h2>
        <ul className={moduleStyles.list}>
          <li className={moduleStyles.listItem}>
            <p className={moduleStyles.listItemTitle}>Noch keine Scans</p>
            <p className={moduleStyles.listItemMeta}>
              Ergebnisse erscheinen hier mit Art, Konfidenz und Link zum Frucht-Buch.
            </p>
          </li>
        </ul>
      </section>

      <section className={moduleStyles.section}>
        <SearchFilters title="Nachfilter für Treffer" />
      </section>
    </main>
  );
}
