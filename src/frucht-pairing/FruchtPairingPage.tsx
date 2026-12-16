import { Suspense } from "react";
import moduleStyles from "@/components/ModulePage.module.css";
import { FruchtPairingView } from "./FruchtPairingView";

export function FruchtPairingPage() {
  return (
    <main className={moduleStyles.page}>
      <header className={moduleStyles.intro}>
        <h1 className={moduleStyles.title}>Frucht-Pairing</h1>
        <p className={moduleStyles.lead}>
          Kombinationen nach Geschmack, Verwendung, Familie und Verwandtschaft.
        </p>
      </header>

      <Suspense fallback={<p className={moduleStyles.muted}>Pairings werden geladen …</p>}>
        <FruchtPairingView />
      </Suspense>
    </main>
  );
}
