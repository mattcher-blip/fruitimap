import Link from "next/link";
import { SearchFilters } from "@/components/SearchFilters";
import { ProHint } from "@/components/ProHint";
import moduleStyles from "@/components/ModulePage.module.css";
import { SpeciesCard } from "./SpeciesCard";
import styles from "./frucht-buch.module.css";

const DEMO = [
  {
    scientificName: "Malus domestica",
    family: "Rosaceae",
    genus: "Malus",
    summary: "Kulturapfel — Beispielkarte für Filter und Profilfelder.",
  },
  {
    scientificName: "Ficus carica",
    family: "Moraceae",
    genus: "Ficus",
    summary: "Echte Feige — Wuchsform, USDA und Verbreitung folgen aus dem ETL.",
  },
];

export function FruchtBuchPage() {
  return (
    <main className={moduleStyles.page}>
      <header className={moduleStyles.intro}>
        <h1 className={moduleStyles.title}>Frucht-Buch</h1>
        <p className={moduleStyles.lead}>
          Artenprofile mit Suchfiltern — Familie, Gattung, USDA, Geschmack und mehr.
        </p>
      </header>

      <nav className={moduleStyles.subnav} aria-label="Frucht-Buch Bereiche">
        <Link href="/frucht-buch" className={`${moduleStyles.sublink} ${moduleStyles.sublinkActive}`}>
          Arten
        </Link>
        <Link href="/frucht-buch/notizblock" className={moduleStyles.sublink}>
          Notizblock
        </Link>
        <Link href="/frucht-buch/wunschliste" className={moduleStyles.sublink}>
          Wunschliste
        </Link>
      </nav>

      <div className={moduleStyles.split}>
        <section className={moduleStyles.section}>
          <SearchFilters title="Arten filtern" />
        </section>
        <section className={styles.results}>
          <div className={styles.resultsHead}>
            <h2 className={moduleStyles.sectionTitle}>Treffer</h2>
            <ProHint compact feature="Gespeicherte Filtersätze" />
          </div>
          <div className={styles.grid}>
            {DEMO.map((item) => (
              <SpeciesCard key={item.scientificName} {...item} />
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}
