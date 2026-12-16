import { ScannerView } from "./ScannerView";
import styles from "./scanner.module.css";

export function ScannerPage() {
  return (
    <main className={styles.page}>
      <header className={styles.intro}>
        <h1 className={styles.title}>Scanner</h1>
        <p className={styles.lead}>
          Einstieg zur Frucht-Identifikation per Foto gegen den Live-Katalog — Treffervorschau mit
          Direktanbindung an Steckbrief, Karte, Notizblock, Wunschliste und Rezepte/Pairing.
        </p>
      </header>

      <ScannerView />
    </main>
  );
}
