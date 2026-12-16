import Link from "next/link";
import styles from "./BookTransitLinks.module.css";

type SpeciesTransitLinksProps = {
  speciesId: string;
  genusName?: string | null;
  /** Zusätzliche Klassenkontexte */
  showMap?: boolean;
  showRecipes?: boolean;
  showPairing?: boolean;
  showBook?: boolean;
};

/** Direktanbindung Steckbrief, Karte, Notizblock, Wunschliste, Rezepte, Pairing. */
export function SpeciesTransitLinks({
  speciesId,
  genusName,
  showMap = true,
  showRecipes = true,
  showPairing = true,
  showBook = true,
}: SpeciesTransitLinksProps) {
  const cladogramHref = genusName
    ? `/kladogramm?genus=${encodeURIComponent(genusName)}&species=${encodeURIComponent(speciesId)}`
    : `/kladogramm?species=${encodeURIComponent(speciesId)}`;

  return (
    <nav className={styles.row} aria-label="Weiterführende Ansichten">
      <Link href={`/frucht-buch/${speciesId}`} className={styles.link}>
        Steckbrief
      </Link>
      {showMap && (
        <Link
          href={`/karte?species=${encodeURIComponent(speciesId)}`}
          className={styles.link}
        >
          Karte
        </Link>
      )}
      {showBook && (
        <>
          <Link href="/frucht-buch/notizblock" className={styles.link}>
            Notizblock
          </Link>
          <Link href="/frucht-buch/wunschliste" className={styles.link}>
            Wunschliste
          </Link>
        </>
      )}
      <Link href={cladogramHref} className={styles.link}>
        Kladogramm
      </Link>
      {showRecipes && (
        <Link
          href={`/rezepte?species=${encodeURIComponent(speciesId)}`}
          className={styles.link}
        >
          Rezepte
        </Link>
      )}
      {showPairing && (
        <Link
          href={`/frucht-pairing?species=${encodeURIComponent(speciesId)}`}
          className={styles.link}
        >
          Pairing
        </Link>
      )}
    </nav>
  );
}
