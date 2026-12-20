import Link from "next/link";
import moduleStyles from "@/components/ModulePage.module.css";
import { WunschlisteView } from "./WunschlisteView";

export function WunschlistePage() {
  return (
    <main className={moduleStyles.page}>
      <header className={moduleStyles.intro}>
        <h1 className={moduleStyles.title}>Wunschliste</h1>
        <p className={moduleStyles.lead}>
          Dein Wunschregal für Früchte, Samen und Jungpflanzen. Einträge entstehen im
          Frucht-Modal aus dem Buch oder von der Weltkarte.
        </p>
      </header>

      <nav className={moduleStyles.subnav} aria-label="Frucht-Buch Bereiche">
        <Link href="/frucht-buch" className={moduleStyles.sublink}>
          Arten
        </Link>
        <Link href="/frucht-buch/notizblock" className={moduleStyles.sublink}>
          Notizblock
        </Link>
        <Link
          href="/frucht-buch/wunschliste"
          className={`${moduleStyles.sublink} ${moduleStyles.sublinkActive}`}
        >
          Wunschliste
        </Link>
      </nav>

      <WunschlisteView />
    </main>
  );
}
