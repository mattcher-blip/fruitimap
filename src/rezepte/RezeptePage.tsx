import { SearchFilters } from "@/components/SearchFilters";
import { ProHint } from "@/components/ProHint";
import moduleStyles from "@/components/ModulePage.module.css";

export function RezeptePage() {
  return (
    <main className={moduleStyles.page}>
      <header className={moduleStyles.intro}>
        <h1 className={moduleStyles.title}>Rezepte</h1>
        <p className={moduleStyles.lead}>
          Gerichte und Zubereitungen, gefiltert nach Frucht, Geschmack und Verwendung.
        </p>
      </header>

      <section className={moduleStyles.section}>
        <h2 className={moduleStyles.sectionTitle}>Sammlung</h2>
        <ul className={moduleStyles.list}>
          <li className={moduleStyles.listItem}>
            <p className={moduleStyles.listItemTitle}>Noch keine Rezepte</p>
            <p className={moduleStyles.listItemMeta}>
              Später verknüpft mit Artenprofilen und Pairing-Vorschlägen.
            </p>
          </li>
        </ul>
        <ProHint feature="Community-Rezepte und Merkliste" />
      </section>

      <section className={moduleStyles.section}>
        <SearchFilters title="Rezeptfilter" />
      </section>
    </main>
  );
}
