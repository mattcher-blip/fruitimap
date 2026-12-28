"use client";

import Link from "next/link";
import { bookCopy, fillBookCopy, formatBookCount } from "@/lib/book-copy";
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
  language = "de",
}: GenusOutlookLeafProps) {
  const copy = bookCopy(language);
  const missingShown = outlook.missingSpecies.length;
  const remaining = Math.max(outlook.acceptedCountKew - outlook.presentCount, 0);

  return (
    <article className={styles.leaf} aria-labelledby="genus-outlook-title">
      <p className={styles.pageKicker}>
        {meta.pageNumber > 0
          ? `${copy.page} ${formatBookCount(meta.pageNumber, language)} / ${formatBookCount(meta.pageCount, language)}`
          : copy.genusOutlook}
      </p>
      <p className={styles.kicker}>
        {[outlook.family, outlook.genus].filter(Boolean).join(" · ") || outlook.genus}
      </p>
      <h1 id="genus-outlook-title" className={styles.title}>
        {outlook.title}
      </h1>
      <p className={styles.lead}>
        {fillBookCopy(copy.outlookLead, {
          present: formatBookCount(outlook.presentCount, language),
          genus: outlook.genus,
          accepted: formatBookCount(outlook.acceptedCountKew, language),
          remaining: formatBookCount(remaining, language),
        })}
      </p>
      <p className={styles.note}>{copy.outlookStock}</p>
      {outlook.note ? <p className={styles.note}>{outlook.note}</p> : null}
      {missingShown > 0 ? (
        <section className={styles.missing} aria-label={copy.missingSpecies}>
          <h2 className={styles.missingTitle}>
            {copy.missingSpecies} · {formatBookCount(missingShown, language)}
          </h2>
          <ul className={styles.missingList}>
            {outlook.missingSpecies.map((name) => (
              <li key={name}>{name}</li>
            ))}
          </ul>
        </section>
      ) : (
        <p className={styles.note}>{copy.missingEmpty}</p>
      )}

      <footer className={styles.leafFoot}>
        {meta.prevId ? (
          interactive && onPrev ? (
            <button type="button" className={styles.pageBtn} onClick={onPrev}>
              {copy.prevPage}
            </button>
          ) : (
            <Link href={bookPageHref(meta.prevId, language)} className={styles.pageLink}>
              {copy.prevPage}
            </Link>
          )
        ) : (
          <span className={styles.pageLinkMuted}>{copy.start}</span>
        )}
        <Link href={withBookLanguage("/frucht-buch?inhalt=1", language)} className={styles.pageLink}>
          {copy.contents}
        </Link>
        {meta.nextId ? (
          interactive && onNext ? (
            <button type="button" className={styles.pageBtn} onClick={onNext}>
              {copy.nextPage}
            </button>
          ) : (
            <Link href={bookPageHref(meta.nextId, language)} className={styles.pageLink}>
              {copy.nextPage}
            </Link>
          )
        ) : (
          <span className={styles.pageLinkMuted}>{copy.end}</span>
        )}
      </footer>
    </article>
  );
}
