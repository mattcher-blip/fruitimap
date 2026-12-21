"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { fetchSteckbrief } from "@/lib/catalog/client";
import { pickFruitPlate } from "@/lib/fruit-media";
import { pickVernacularName } from "@/lib/book-sort";
import { readBookStreamState } from "@/frucht-buch/book-storage";
import { getSteckbriefById, type SpeciesSteckbrief } from "@/lib/species";
import { PhotoPlaceholder } from "@/frucht-buch/PhotoPlaceholder";
import { WishlistEditor } from "./WishlistEditor";
import styles from "./FruitModal.module.css";

type FruitModalProps = {
  speciesId: string;
  focusWishId?: string | null;
  onClose: () => void;
  onWishlistChanged?: () => void;
};

export function preferredGermanName(
  steckbrief: SpeciesSteckbrief | undefined,
  fallback: string,
  language = "de",
) {
  const picked = pickVernacularName(steckbrief?.vernacular_names ?? [], language);
  return picked || fallback;
}

export function FruitModal({
  speciesId,
  focusWishId,
  onClose,
  onWishlistChanged,
}: FruitModalProps) {
  const [data, setData] = useState<SpeciesSteckbrief | null>(
    () => getSteckbriefById(speciesId) ?? null,
  );
  const [photoFailed, setPhotoFailed] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setPhotoFailed(false);
    setError(null);
    const locale = readBookStreamState().language;
    void fetchSteckbrief(speciesId, { locale, includeMeta: false })
      .then((result) => {
        if (!cancelled) setData(result.data);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const demo = getSteckbriefById(speciesId);
        if (demo) setData(demo);
        else setError(err instanceof Error ? err.message : "Art laden fehlgeschlagen");
      });
    return () => {
      cancelled = true;
    };
  }, [speciesId]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const scientific = data?.species.scientific_name ?? speciesId;
  const german = preferredGermanName(
    data ?? undefined,
    scientific,
    typeof window === "undefined" ? "de" : readBookStreamState().language,
  );
  const plate = data ? pickFruitPlate(data.media) : null;
  const showPhoto = Boolean(plate?.url) && !photoFailed;

  return (
    <div
      className={styles.scrim}
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className={styles.modal}
        role="dialog"
        aria-modal="true"
        aria-label={german}
      >
        <header className={styles.header}>
          <div>
            <h3 className={styles.title}>{german}</h3>
            <p className={styles.botanical}>{scientific}</p>
          </div>
          <button
            type="button"
            className={styles.close}
            onClick={onClose}
            aria-label="Frucht schließen"
          >
            ×
          </button>
        </header>

        <div className={styles.body}>
          <div className={styles.plate}>
            {showPhoto ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                className={styles.plateImg}
                src={plate?.url ?? ""}
                alt={plate?.caption || scientific}
                decoding="async"
                onError={() => setPhotoFailed(true)}
              />
            ) : (
              <PhotoPlaceholder
                scientificName={scientific}
                family={data?.family.scientific_name}
                genus={data?.genus.scientific_name}
              />
            )}
          </div>

          {error && <p className={styles.error}>{error}</p>}

          {data?.profile.unique_feature ? (
            <p className={styles.note}>{data.profile.unique_feature}</p>
          ) : null}

          <WishlistEditor
            speciesId={speciesId}
            focusWishId={focusWishId}
            onChanged={onWishlistChanged}
          />

          <nav className={styles.links} aria-label="Weitere Wege">
            <Link href={`/frucht-buch/${encodeURIComponent(speciesId)}`}>
              Steckbrief öffnen
            </Link>
            <Link href={`/karte?species=${encodeURIComponent(speciesId)}`}>
              Auf Karte zeigen
            </Link>
          </nav>
        </div>
      </div>
    </div>
  );
}
