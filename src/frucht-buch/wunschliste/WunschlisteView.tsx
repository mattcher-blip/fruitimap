"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FruitModal, preferredGermanName } from "@/components/FruitModal";
import { PhotoPlaceholder } from "@/frucht-buch/PhotoPlaceholder";
import { fetchSteckbrief } from "@/lib/catalog/client";
import { fruitMediaDisplayUrl, pickFruitPlate } from "@/lib/fruit-media";
import { useAppLocale } from "@/lib/use-app-locale";
import { getSteckbriefById, type SpeciesSteckbrief } from "@/lib/species";
import {
  WISH_SORT_LABELS,
  WISH_STATUS_LABELS,
  WISH_TYPE_LABELS,
  listWishlist,
  sortWishlist,
  type WishlistItem,
  type WishlistSort,
} from "@/lib/wishlist";
import styles from "./wunschliste.module.css";

const INTRO_KEY = "fruitimap.wishlist.intro";
const INTRO_SRC = "/videos/wishlist-intro.mp4";
const SHELF_COLUMNS_MIN = 4;

type IntroPhase = "boot" | "intro" | "fade" | "shelf";

type ShelfEntry = {
  item: WishlistItem;
  steckbrief: SpeciesSteckbrief | null;
  germanName: string;
  scientificName: string;
  photoUrl: string | null;
};

function readIntroSeen(): boolean {
  try {
    return window.sessionStorage.getItem(INTRO_KEY) === "1";
  } catch {
    return false;
  }
}

function writeIntroSeen() {
  try {
    window.sessionStorage.setItem(INTRO_KEY, "1");
  } catch {
    /* Session-Speicher kann blockiert sein */
  }
}

export function WunschlisteView() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [items, setItems] = useState<WishlistItem[]>([]);
  const [catalog, setCatalog] = useState<Record<string, SpeciesSteckbrief | null>>({});
  const [sort, setSort] = useState<WishlistSort>("priority");
  const [error, setError] = useState<string | null>(null);
  const [introPhase, setIntroPhase] = useState<IntroPhase>("boot");
  const [openWish, setOpenWish] = useState<{ speciesId: string; wishId: string } | null>(
    null,
  );
  const language = useAppLocale();

  useEffect(() => {
    setCatalog({});
  }, [language]);

  const reload = useCallback(async () => {
    setItems(await listWishlist());
  }, []);

  useEffect(() => {
    void reload().catch((err: unknown) => {
      setError(err instanceof Error ? err.message : "Laden fehlgeschlagen");
    });
  }, [reload]);

  useEffect(() => {
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setIntroPhase(readIntroSeen() || reduceMotion ? "shelf" : "intro");
  }, []);

  useEffect(() => {
    const missing = [...new Set(items.map((item) => item.species_id))].filter(
      (id) => !(id in catalog),
    );
    if (missing.length === 0) return;
    let cancelled = false;
    void Promise.all(
      missing.map(async (speciesId) => {
        try {
          const result = await fetchSteckbrief(speciesId, {
            locale: language,
            includeMeta: false,
          });
          return [speciesId, result.data] as const;
        } catch {
          return [speciesId, getSteckbriefById(speciesId) ?? null] as const;
        }
      }),
    ).then((rows) => {
      if (cancelled) return;
      setCatalog((current) => {
        const next = { ...current };
        for (const [speciesId, steckbrief] of rows) next[speciesId] = steckbrief;
        return next;
      });
    });
    return () => {
      cancelled = true;
    };
  }, [catalog, items, language]);

  const entries = useMemo<ShelfEntry[]>(() => {
    const mapped = items.map((item) => {
      const steckbrief = catalog[item.species_id] ?? null;
      const scientificName = steckbrief?.species.scientific_name ?? item.species_id;
      return {
        item,
        steckbrief,
        scientificName,
        germanName: preferredGermanName(
          steckbrief ?? undefined,
          scientificName,
          language,
        ),
        photoUrl: steckbrief
          ? fruitMediaDisplayUrl(pickFruitPlate(steckbrief.media)?.url, "thumb")
          : null,
      };
    });
    const sorted = sortWishlist(
      mapped.map((entry) => entry.item),
      sort,
      (item) => {
        const match = mapped.find((entry) => entry.item.id === item.id);
        return match?.germanName || match?.scientificName || item.species_id;
      },
    );
    return sorted
      .map((item) => mapped.find((entry) => entry.item.id === item.id))
      .filter((entry): entry is ShelfEntry => Boolean(entry));
  }, [catalog, items, sort, language]);

  const emptySlots = Math.max(
    0,
    SHELF_COLUMNS_MIN - (entries.length % SHELF_COLUMNS_MIN || SHELF_COLUMNS_MIN),
  );

  function finishIntro() {
    writeIntroSeen();
    setIntroPhase("fade");
    window.setTimeout(() => setIntroPhase("shelf"), 700);
  }

  function failIntro() {
    writeIntroSeen();
    setIntroPhase("shelf");
  }

  function replayIntro() {
    setIntroPhase("intro");
    const video = videoRef.current;
    if (!video) return;
    video.currentTime = 0;
    void video.play().catch(() => {
      /* Autoplay kann blockiert sein; Überspringen bleibt sichtbar */
    });
  }

  const showIntro = introPhase === "intro" || introPhase === "fade";
  const showShelf = introPhase === "shelf" || introPhase === "fade";

  return (
    <div className={styles.stage}>
      {showIntro && (
        <div
          className={
            introPhase === "fade" ? `${styles.intro} ${styles.introFade}` : styles.intro
          }
        >
          <video
            ref={videoRef}
            className={styles.introVideo}
            src={INTRO_SRC}
            playsInline
            muted
            autoPlay
            onEnded={finishIntro}
            onError={failIntro}
          />
          <div className={styles.introActions}>
            <button type="button" className={styles.introBtn} onClick={replayIntro}>
              Intro abspielen
            </button>
            <button type="button" className={styles.introSkip} onClick={finishIntro}>
              Überspringen
            </button>
          </div>
        </div>
      )}

      <section
        className={
          showShelf
            ? introPhase === "fade"
              ? `${styles.shelfWrap} ${styles.shelfReveal}`
              : styles.shelfWrap
            : `${styles.shelfWrap} ${styles.shelfHidden}`
        }
        aria-hidden={!showShelf}
      >
        <div className={styles.toolbar}>
          <div>
            <h2 className={styles.shelfTitle}>Mein Wunschregal</h2>
            <p className={styles.shelfLead}>
              {entries.length} {entries.length === 1 ? "Fach" : "Fächer"} · Wünsche
              kommen aus dem Frucht-Modal im Buch oder auf der Weltkarte.
            </p>
          </div>
          <div className={styles.toolbarActions}>
            <label className={styles.sortLabel}>
              Sortierung
              <select
                className={styles.sortSelect}
                value={sort}
                onChange={(event) => setSort(event.target.value as WishlistSort)}
              >
                {(Object.keys(WISH_SORT_LABELS) as WishlistSort[]).map((key) => (
                  <option key={key} value={key}>
                    {WISH_SORT_LABELS[key]}
                  </option>
                ))}
              </select>
            </label>
            <button type="button" className={styles.replayBtn} onClick={replayIntro}>
              Intro abspielen
            </button>
          </div>
        </div>

        {error && <p className={styles.error}>{error}</p>}

        {entries.length === 0 ? (
          <p className={styles.empty}>
            Das Regal ist noch leer. Öffne eine Frucht im Buch oder auf der Weltkarte
            und lege sie dort auf die Wunschliste.
          </p>
        ) : (
          <div className={styles.cabinet} aria-label="Wunschregal">
            <ol className={styles.shelf}>
              {entries.map((entry, index) => (
                <li key={entry.item.id}>
                  <button
                    type="button"
                    className={styles.slot}
                    onClick={() =>
                      setOpenWish({
                        speciesId: entry.item.species_id,
                        wishId: entry.item.id,
                      })
                    }
                  >
                    <span className={styles.slotNumber}>{index + 1}</span>
                    <span className={styles.slotPhoto}>
                      {entry.photoUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={entry.photoUrl}
                          alt=""
                          loading="lazy"
                          decoding="async"
                          onError={(event) => {
                            event.currentTarget.style.display = "none";
                          }}
                        />
                      ) : (
                        <PhotoPlaceholder
                          scientificName={entry.scientificName}
                          family={entry.steckbrief?.family.scientific_name}
                          genus={entry.steckbrief?.genus.scientific_name}
                          variant="card"
                        />
                      )}
                    </span>
                    <span className={styles.slotGerman}>{entry.germanName}</span>
                    <span className={styles.slotScientific}>{entry.scientificName}</span>
                    <span
                      className={[
                        styles.badge,
                        entry.item.status === "found" ? styles.badgeFound : "",
                        entry.item.status === "done" ? styles.badgeDone : "",
                      ]
                        .filter(Boolean)
                        .join(" ")}
                    >
                      {WISH_STATUS_LABELS[entry.item.status]}
                    </span>
                    <span className={styles.slotMeta}>
                      {WISH_TYPE_LABELS[entry.item.wish_type]} · Prio {entry.item.priority}
                    </span>
                  </button>
                </li>
              ))}
              {Array.from({ length: emptySlots }, (_, index) => (
                <li key={`empty-${index}`} aria-hidden>
                  <div className={styles.slotEmpty}>
                    <span className={styles.slotNumber}>
                      {entries.length + index + 1}
                    </span>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        )}
      </section>

      {openWish && (
        <FruitModal
          speciesId={openWish.speciesId}
          focusWishId={openWish.wishId}
          onClose={() => setOpenWish(null)}
          onWishlistChanged={() => {
            void reload();
          }}
        />
      )}
    </div>
  );
}
