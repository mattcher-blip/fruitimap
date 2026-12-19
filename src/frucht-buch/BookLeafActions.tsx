"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { listWishlist, toggleSpeciesWishlist } from "@/lib/wishlist";
import {
  clearBookmark,
  readBookmark,
  readBookStreamState,
  writeBookmark,
  writeMapFromBook,
  type BookBookmark,
} from "./book-storage";
import { useBookReaderNav } from "./BookReaderContext";
import styles from "./book-reader.module.css";

type BookLeafActionsProps = {
  speciesId: string;
  scientificName: string;
};

export function BookLeafActions({
  speciesId,
  scientificName,
}: BookLeafActionsProps) {
  const router = useRouter();
  const readerNav = useBookReaderNav();
  const [bookmark, setBookmark] = useState<BookBookmark | null>(null);
  const [onWishlist, setOnWishlist] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setBookmark(readBookmark());
    listWishlist()
      .then((rows) => setOnWishlist(rows.some((row) => row.species_id === speciesId)))
      .catch(() => setOnWishlist(false));
  }, [speciesId]);

  const isBookmarked = bookmark?.speciesId === speciesId;

  function toggleBookmark() {
    if (isBookmarked) {
      clearBookmark();
      setBookmark(null);
      return;
    }
    const next = { speciesId, scientificName };
    writeBookmark(next);
    setBookmark(next);
  }

  async function toggleWish() {
    setBusy(true);
    try {
      const next = await toggleSpeciesWishlist(speciesId);
      setOnWishlist(next);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={styles.actions} aria-label="Merklisten">
      <button
        type="button"
        className={`${styles.actionBtn} ${styles.actionBookmark}${isBookmarked ? ` ${styles.actionOn}` : ""}`}
        aria-pressed={isBookmarked}
        onClick={toggleBookmark}
      >
        {isBookmarked ? "Lesezeichen entfernen" : "Lesezeichen setzen"}
      </button>
      <button
        type="button"
        className={`${styles.actionBtn} ${styles.actionJump}`}
        disabled={!bookmark}
        onClick={() => {
          if (!bookmark) return;
          if (readerNav) readerNav.jumpToSpecies(bookmark.speciesId);
          else router.push(`/frucht-buch/${bookmark.speciesId}`);
        }}
      >
        Zum Lesezeichen springen
      </button>
      <button
        type="button"
        className={`${styles.actionBtn} ${styles.actionWish}${onWishlist ? ` ${styles.actionOn}` : ""}`}
        aria-pressed={onWishlist}
        disabled={busy}
        onClick={() => void toggleWish()}
      >
        {onWishlist ? "Von Wunschliste nehmen" : "Auf Wunschliste"}
      </button>
      <button
        type="button"
        className={`${styles.actionBtn} ${styles.actionMap}`}
        onClick={() => {
          void (async () => {
            const stream = readBookStreamState();
            const bookmark = readBookmark();
            let speciesIds = stream.search.speciesIds;
            if (stream.bookmarkOnly && bookmark) {
              speciesIds = [bookmark.speciesId];
            }
            if (stream.wishlistOnly) {
              try {
                const rows = await listWishlist();
                const wishIds = [...new Set(rows.map((row) => row.species_id))];
                speciesIds = speciesIds
                  ? speciesIds.filter((id) => wishIds.includes(id))
                  : wishIds;
              } catch {
                speciesIds = speciesIds ?? [];
              }
            }
            writeMapFromBook({
              scope: stream.scope,
              search: speciesIds
                ? { ...stream.search, speciesIds }
                : stream.search,
            });
            router.push(
              `/karte?from=book&species=${encodeURIComponent(speciesId)}`,
            );
          })();
        }}
      >
        Auf Karte zeigen
      </button>
    </div>
  );
}
