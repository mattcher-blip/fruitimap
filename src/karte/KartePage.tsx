import { Suspense } from "react";
import { KarteView } from "./KarteView";
import styles from "./karte.module.css";

export function KartePage() {
  return (
    <main className={styles.page}>
      <header className={styles.intro}>
        <h1 className={styles.title}>Karte</h1>
        <p className={styles.lead}>
          Fundspots und Cluster — Spot-Logik analog FloraSpotter, verknüpft mit Suchfiltern und
          Art-Steckbriefen.
        </p>
      </header>

      <Suspense fallback={<p className={styles.empty}>Karte wird geladen …</p>}>
        <KarteView />
      </Suspense>
    </main>
  );
}
