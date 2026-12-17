import { Suspense } from "react";
import { KarteView } from "./KarteView";
import styles from "./karte.module.css";

export function KartePage() {
  return (
    <main className={styles.pageFull}>
      <Suspense fallback={<p className={styles.empty}>Karte wird geladen …</p>}>
        <KarteView />
      </Suspense>
    </main>
  );
}
