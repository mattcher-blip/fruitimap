"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { FruitModal } from "@/components/FruitModal";
import { listWishlist } from "@/lib/wishlist";
import { bookPageHref } from "@/lib/book-pages";
import { useAppLocale } from "@/lib/use-app-locale";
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
  const language = useAppLocale();
  const [bookmark, setBookmark] = useState<BookBookmark | null>(null);
  const [onWishlist, setOnWishlist] = useState(false);
  const [wishOpen, setWishOpen] = useState(false);

  const refreshWishlist = useCallback(() => {
    listWishlist()
      .then((rows) => setOnWishlist(rows.some((row) => row.species_id === speciesId)))
      .catch(() => setOnWishlist(false));
  }, [speciesId]);

  useEffect(() => {
    setBookmark(readBookmark());
    refreshWishlist();
  }, [refreshWishlist]);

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

  return (
    <>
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
          else router.push(bookPageHref(bookmark.speciesId, language));
        }}
      >
        Zum Lesezeichen springen
      </button>
      <button
        type="button"
        className={`${styles.actionBtn} ${styles.actionWish}${onWishlist ? ` ${styles.actionOn}` : ""}`}
        aria-pressed={onWishlist}
        onClick={() => setWishOpen(true)}
      >
        {onWishlist ? "Wunsch bearbeiten" : "Auf Wunschliste"}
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
    {wishOpen && (
      <FruitModal
        speciesId={speciesId}
        onClose={() => setWishOpen(false)}
        onWishlistChanged={refreshWishlist}
      />
    )}
    </>
  );
}
