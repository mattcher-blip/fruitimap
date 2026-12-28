"use client";

import Link from "next/link";
import { formatCount } from "@/lib/catalog/scope";
import type { BookLeafMeta, GenusOutlookPayload } from "@/lib/catalog/types";
import { bookPageHref, withBookLanguage } from "@/lib/book-pages";
import styles from "./GenusOutlookLeaf.module.css";

type GenusOutlookLeafProps = {
  outlook: GenusOutlookPayload;
  meta: BookLeafMeta;
  interactive?: boolean;
  onPrev?: () => void;
  onNext?: () => void;
  language?: string;
};

export function GenusOutlookLeaf({
  outlook,
  meta,
  interactive = true,
  onPrev,
  onNext,
  language,
}: GenusOutlookLeafProps) {
  const missingShown = outlook.missingSpecies.length;
  const remaining = Math.max(outlook.acceptedCountKew - outlook.presentCount, 0);

  return (
    <article className={styles.leaf} aria-labelledby="genus-outlook-title">
      <p className={styles.pageKicker}>
        {meta.pageNumber > 0
          ? `Seite ${formatCount(meta.pageNumber)} / ${formatCount(meta.pageCount)}`
          : "Gattungs-Ausblick"}
      </p>
      <p className={styles.kicker}>
        {[outlook.family, outlook.genus].filter(Boolean).join(" · ") || outlook.genus}
      </p>
      <h1 id="genus-outlook-title" className={styles.title}>
        {outlook.title}
      </h1>
      <p className={styles.lead}>
        Im Buch stehen derzeit {formatCount(outlook.presentCount)} Arten der Gattung{" "}
        {outlook.genus}. Kew/POWO listet {formatCount(outlook.acceptedCountKew)}{" "}
        akzeptierte Arten. {formatCount(remaining)} Einträge folgen später.
      </p>
      <p className={styles.note}>
        Fruitimap zeigt derzeit den importierten Kernbestand von 5.305 essbaren
        Fruchtarten. Weitere Arten folgen laufend.
      </p>
      {outlook.note ? <p className={styles.note}>{outlook.note}</p> : null}
      {missingShown > 0 ? (
        <section className={styles.missing} aria-label="Noch fehlende Arten">
          <h2 className={styles.missingTitle}>
            Noch nicht im Buch · {formatCount(missingShown)}
          </h2>
          <ul className={styles.missingList}>
            {outlook.missingSpecies.map((name) => (
              <li key={name}>{name}</li>
            ))}
          </ul>
        </section>
      ) : (
        <p className={styles.note}>
          Die hinterlegte Fehliste ist leer; die Zählung bleibt am Kew/POWO-Stand
          ausgerichtet.
        </p>
      )}

      <footer className={styles.leafFoot}>
        {meta.prevId ? (
          interactive && onPrev ? (
            <button type="button" className={styles.pageBtn} onClick={onPrev}>
              Vorige Seite
            </button>
          ) : (
            <Link href={bookPageHref(meta.prevId, language)} className={styles.pageLink}>
              Vorige Seite
            </Link>
          )
        ) : (
          <span className={styles.pageLinkMuted}>Anfang</span>
        )}
        <Link href={withBookLanguage("/frucht-buch?inhalt=1", language)} className={styles.pageLink}>
          Inhalt
        </Link>
        {meta.nextId ? (
          interactive && onNext ? (
            <button type="button" className={styles.pageBtn} onClick={onNext}>
              Nächste Seite
            </button>
          ) : (
            <Link href={bookPageHref(meta.nextId, language)} className={styles.pageLink}>
              Nächste Seite
            </Link>
          )
        ) : (
          <span className={styles.pageLinkMuted}>Ende</span>
        )}
      </footer>
    </article>
  );
}
