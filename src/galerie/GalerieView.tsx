"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useCatalogSession } from "@/components/CatalogSession";
import { fetchCatalogSearch } from "@/lib/catalog/client";
import { fruitMediaDisplayUrl } from "@/lib/fruit-media";
import type { SpeciesListItem } from "@/lib/catalog/types";
import { PhotoPlaceholder } from "@/frucht-buch/PhotoPlaceholder";
import styles from "./galerie.module.css";

const PAGE_SIZE = 24;

function creditOf(item: SpeciesListItem): string {
  return [item.photoAttribution, item.photoLicense].filter(Boolean).join(" · ");
}

function hasRequiredCredit(item: SpeciesListItem): boolean {
  return Boolean(item.hasPhoto && item.photoUrl && creditOf(item));
}

export function GalerieView() {
  const session = useCatalogSession();
  const params = useSearchParams();
  const focusSpecies = params.get("species") || session.activeSpeciesId;
  const [items, setItems] = useState<SpeciesListItem[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [photoOnly, setPhotoOnly] = useState(true);
  const loadSeqRef = useRef(0);

  const load = useCallback(
    async (nextPage: number, append: boolean) => {
      const seq = ++loadSeqRef.current;
      setPending(true);
      setError(null);
      try {
        const result = await fetchCatalogSearch({
          scope: session.stream.scope,
          search: {
            ...session.effectiveSearch,
            photoOnly,
            photoOpen: !photoOnly,
            traitMode: photoOnly ? "strict" : session.effectiveSearch.traitMode,
          },
          page: nextPage,
          pageSize: PAGE_SIZE,
          language: session.stream.language,
        });
        if (seq !== loadSeqRef.current) return;
        const nextItems = photoOnly
          ? result.items.filter((item) => hasRequiredCredit(item))
          : result.items;
        setItems((prev) => (append ? [...prev, ...nextItems] : nextItems));
        setTotal(result.total);
        setPage(result.page);
      } catch (err) {
        if (seq !== loadSeqRef.current) return;
        setError(err instanceof Error ? err.message : "Galerie konnte nicht geladen werden");
        if (!append) setItems([]);
      } finally {
        if (seq === loadSeqRef.current) setPending(false);
      }
    },
    [photoOnly, session.effectiveSearch, session.stream.language, session.stream.scope],
  );

  useEffect(() => {
    if (!session.hydrated) return;
    void load(1, false);
  }, [load, session.hydrated]);

  useEffect(() => {
    if (!focusSpecies) return;
    const node = document.getElementById(`galerie-${focusSpecies}`);
    node?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [focusSpecies, items]);

  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <main className={styles.page}>
      <header className={styles.head}>
        <h1 className={styles.title}>Galerie</h1>
        <p className={styles.lead}>
          Fortlaufender Bildstrom mit Lizenz und Attribution. Ein Klick öffnet die Buchseite.
        </p>
      </header>

      <div className={styles.filters} aria-label="Galerie-Filter">
        <label className={styles.check}>
          <input
            type="checkbox"
            checked={photoOnly}
            onChange={(event) => setPhotoOnly(event.target.checked)}
          />
          Nur mit Foto
        </label>
        <label className={styles.check}>
          <input
            type="checkbox"
            checked={session.stream.bookmarkOnly}
            onChange={(event) =>
              session.setStream((prev) => ({
                ...prev,
                bookmarkOnly: event.target.checked,
              }))
            }
          />
          Lesezeichen
        </label>
        <label className={styles.check}>
          <input
            type="checkbox"
            checked={session.stream.wishlistOnly}
            onChange={(event) =>
              session.setStream((prev) => ({
                ...prev,
                wishlistOnly: event.target.checked,
              }))
            }
          />
          Wunschliste
        </label>
        <p className={styles.meta}>
          Sprache {session.stream.language.toUpperCase()} · {total} Treffer
        </p>
      </div>

      {error && <p className={styles.error}>{error}</p>}

      <div className={styles.stream}>
        {items.map((item) => {
          const credited = hasRequiredCredit(item);
          const src =
            fruitMediaDisplayUrl(item.photoUrl, "medium") ?? item.photoUrl ?? "";
          return (
            <article
              key={item.id}
              id={`galerie-${item.id}`}
              className={`${styles.card} ${focusSpecies === item.id ? styles.cardActive : ""}`}
              style={{ borderLeftColor: item.groupColorHex || "#1E4D3B" }}
            >
              {item.isBookmarkedDogEar ? <span className={styles.dogEar} aria-hidden /> : null}
              <Link
                href={`/frucht-buch/${item.id}`}
                className={styles.link}
                onClick={() => session.setActiveSpeciesId(item.id)}
              >
                {credited ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    className={styles.image}
                    src={src}
                    alt={item.scientificName}
                    loading="lazy"
                  />
                ) : (
                  <PhotoPlaceholder
                    scientificName={item.scientificName}
                    family={item.family}
                    genus={item.genus}
                    variant="card"
                  />
                )}
                <div className={styles.copy}>
                  <h2 className={styles.name}>{item.scientificName}</h2>
                  {item.vernacularName && (
                    <p className={styles.vernacular}>{item.vernacularName}</p>
                  )}
                  <p className={styles.credit}>
                    {credited
                      ? creditOf(item)
                      : "Kein freigegebenes Foto mit Lizenz und Attribution"}
                  </p>
                </div>
              </Link>
            </article>
          );
        })}
      </div>

      {page < pageCount && (
        <button
          type="button"
          className={styles.more}
          disabled={pending}
          onClick={() => void load(page + 1, true)}
        >
          Weitere Bilder
        </button>
      )}
    </main>
  );
}
