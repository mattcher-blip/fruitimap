import Link from "next/link";
import styles from "./BookTransitLinks.module.css";

type BookTransitLinksProps = {
  speciesId?: string | null;
};

/** Direkte Übergänge ins Frucht-Buch inkl. Notizblock und Wunschliste. */
export function BookTransitLinks({ speciesId }: BookTransitLinksProps) {
  const steckbrief = speciesId ? `/frucht-buch/${speciesId}` : "/frucht-buch";

  return (
    <nav className={styles.row} aria-label="Zum Frucht-Buch">
      <Link href={steckbrief} className={styles.link}>
        {speciesId ? "Art-Steckbrief" : "Frucht-Buch"}
      </Link>
      <Link href="/frucht-buch/notizblock" className={styles.link}>
        Notizblock
      </Link>
      <Link href="/frucht-buch/wunschliste" className={styles.link}>
        Wunschliste
      </Link>
    </nav>
  );
}
