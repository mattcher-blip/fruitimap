import Link from "next/link";
import { ProHint } from "@/components/ProHint";
import moduleStyles from "@/components/ModulePage.module.css";
import styles from "../frucht-buch.module.css";

export function WunschlistePage() {
  return (
    <main className={moduleStyles.page}>
      <header className={moduleStyles.intro}>
        <h1 className={moduleStyles.title}>Wunschliste</h1>
        <p className={moduleStyles.lead}>
          Arten merken, priorisieren und später auf der Karte oder im Scanner wiederfinden.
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

      <section className={moduleStyles.section}>
        <h2 className={moduleStyles.sectionTitle}>Gemerkte Arten</h2>
        <ul className={moduleStyles.list}>
          <li className={moduleStyles.listItem}>
            <p className={moduleStyles.listItemTitle}>Liste ist leer</p>
            <p className={moduleStyles.listItemMeta}>
              Entspricht später der Tabelle <code>wishlist_items</code> (user + species).
            </p>
          </li>
        </ul>
        <div className={styles.proWrap}>
          <ProHint feature="Geteilte Wunschlisten und Prioritäten-Sync" />
        </div>
      </section>
    </main>
  );
}
