import Link from "next/link";
import { ProHint } from "@/components/ProHint";
import moduleStyles from "@/components/ModulePage.module.css";
import styles from "../frucht-buch.module.css";

export function NotizblockPage() {
  return (
    <main className={moduleStyles.page}>
      <header className={moduleStyles.intro}>
        <h1 className={moduleStyles.title}>Notizblock</h1>
        <p className={moduleStyles.lead}>
          Persönliche Notizen zu Arten, Spots und Verkostungen — lokal und später sync.
        </p>
      </header>

      <nav className={moduleStyles.subnav} aria-label="Frucht-Buch Bereiche">
        <Link href="/frucht-buch" className={moduleStyles.sublink}>
          Arten
        </Link>
        <Link
          href="/frucht-buch/notizblock"
          className={`${moduleStyles.sublink} ${moduleStyles.sublinkActive}`}
        >
          Notizblock
        </Link>
        <Link href="/frucht-buch/wunschliste" className={moduleStyles.sublink}>
          Wunschliste
        </Link>
      </nav>

      <section className={moduleStyles.section}>
        <h2 className={moduleStyles.sectionTitle}>Neue Notiz</h2>
        <div className={styles.form}>
          <input className={styles.input} type="text" placeholder="Titel / Art" disabled />
          <textarea
            className={styles.textarea}
            placeholder="Beobachtung, Geschmack, Standort …"
            disabled
          />
          <button className={styles.button} type="button" disabled>
            Speichern
          </button>
        </div>
      </section>

      <section className={moduleStyles.section}>
        <h2 className={moduleStyles.sectionTitle}>Einträge</h2>
        <p className={moduleStyles.muted}>Noch keine Notizen. Anbindung an Nutzerkonto folgt.</p>
        <div className={styles.proWrap}>
          <ProHint feature="Sync über Geräte und Spot-Verknüpfung" />
        </div>
      </section>
    </main>
  );
}
