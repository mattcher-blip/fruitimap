import { Suspense } from "react";
import moduleStyles from "@/components/ModulePage.module.css";
import { KladogrammView } from "./KladogrammView";

export function KladogrammPage() {
  return (
    <main className={moduleStyles.page}>
      <header className={moduleStyles.intro}>
        <h1 className={moduleStyles.title}>Kladogramm</h1>
        <p className={moduleStyles.lead}>
          Verwandtschaftslinien über Familie, Gattung und verwandte Arten — mit Filtern und
          Steckbriefen.
        </p>
      </header>

      <Suspense fallback={<p className={moduleStyles.muted}>Kladogramm wird geladen …</p>}>
        <KladogrammView />
      </Suspense>
    </main>
  );
}
