import Link from "next/link";
import styles from "./SpeciesQuickLinks.module.css";

type SpeciesQuickLinksProps = {
  speciesId: string | null | undefined;
  genusName?: string | null;
  compact?: boolean;
};

export function SpeciesQuickLinks({
  speciesId,
  genusName,
  compact = false,
}: SpeciesQuickLinksProps) {
  if (!speciesId) {
    return <span className={styles.muted}>Keine Art verknüpft</span>;
  }

  const cladogramHref = genusName
    ? `/kladogramm?genus=${encodeURIComponent(genusName)}`
    : "/kladogramm";

  return (
    <div className={compact ? `${styles.row} ${styles.compact}` : styles.row}>
      <Link href={`/frucht-buch/${speciesId}`} className={styles.link}>
        Steckbrief
      </Link>
      <Link href={cladogramHref} className={styles.link}>
        Kladogramm
      </Link>
      <Link
        href={`/rezepte?species=${encodeURIComponent(speciesId)}`}
        className={styles.link}
      >
        Rezepte
      </Link>
      <Link
        href={`/frucht-pairing?species=${encodeURIComponent(speciesId)}`}
        className={styles.link}
      >
        Pairing
      </Link>
    </div>
  );
}
