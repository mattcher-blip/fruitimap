"use client";

import styles from "./book.module.css";

type BookCoverProps = {
  onOpen: () => void;
};

function LeafSpray({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 80 80" aria-hidden fill="none">
      <path
        d="M40 8c8 12 22 16 28 28-14-2-24 6-28 18-4-12-14-20-28-18C18 24 32 20 40 8Z"
        stroke="currentColor"
        strokeWidth="1.4"
      />
      <path d="M40 18v40" stroke="currentColor" strokeWidth="1.2" />
      <path d="M40 32c-8 2-14 8-16 16" stroke="currentColor" strokeWidth="1.1" />
      <path d="M40 38c8 2 14 8 16 16" stroke="currentColor" strokeWidth="1.1" />
    </svg>
  );
}

export function BookCover({ onOpen }: BookCoverProps) {
  return (
    <div className={styles.stage}>
      <div className={styles.coverShell}>
        <article className={styles.cover} aria-label="Fruitimap Buchcover">
          <span className={styles.spine} aria-hidden />
          <LeafSpray className={`${styles.botanical} ${styles.botanicalTop}`} />
          <LeafSpray className={`${styles.botanical} ${styles.botanicalBottom}`} />
          <div className={styles.coverInner}>
            <p className={styles.kicker}>Frucht-Lexikon</p>
            <h1 className={styles.title}>Fruitimap</h1>
            <hr className={styles.rule} />
            <p className={styles.subtitle}>
              Ein ruhiges Nachschlagewerk zu essbaren Früchten der Welt
            </p>
            <p className={styles.edition}>Ausgabe 2026</p>
            <button type="button" className={styles.openBtn} onClick={onOpen}>
              Buch öffnen
            </button>
          </div>
        </article>
      </div>
    </div>
  );
}
