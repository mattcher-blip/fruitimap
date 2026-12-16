import styles from "./page.module.css";

export default function HomePage() {
  return (
    <main className={styles.hero}>
      <div className={styles.orb} aria-hidden="true" />
      <div className={styles.orbSoft} aria-hidden="true" />

      <p className={styles.brand}>Fruitimap</p>
      <h1 className={styles.headline}>
        Die Welt der Früchte — kartiert, gescannt, entdeckt.
      </h1>
      <p className={styles.lead}>
        Karte, Scanner, Frucht-Buch, Kladogramm und Rezepte — bald hier.
      </p>
      <div className={styles.cta}>
        <a className={styles.primary} href="#start">
          Bald verfügbar
        </a>
      </div>
    </main>
  );
}
