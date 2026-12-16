import { Suspense } from "react";
import moduleStyles from "@/components/ModulePage.module.css";
import { RezepteView } from "./RezepteView";

export function RezeptePage() {
  return (
    <main className={moduleStyles.page}>
      <header className={moduleStyles.intro}>
        <h1 className={moduleStyles.title}>Rezepte</h1>
        <p className={moduleStyles.lead}>
          Rezeptvorschläge nach Frucht, Geschmack und Verwendung — mit Übergang zum Frucht-Buch.
        </p>
      </header>

      <Suspense fallback={<p className={moduleStyles.muted}>Rezepte werden geladen …</p>}>
        <RezepteView />
      </Suspense>
    </main>
  );
}
