"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ProHint } from "@/components/ProHint";
import { useCatalogSession } from "@/components/CatalogSession";
import { fetchCatalogSearch } from "@/lib/catalog/client";
import { fruitMediaDisplayUrl } from "@/lib/fruit-media";
import {
  MEMORY_CARD_COUNTS,
  isFreeMemoryCount,
  isFreeMemoryPool,
  pickMemoryRound,
  toMemoryItems,
  type MemoryCardCount,
  type MemoryCardItem,
  type MemoryPoolId,
} from "@/lib/memory-pool";
import styles from "./memory.module.css";

type Face = {
  key: string;
  pairId: string;
  item: MemoryCardItem;
  flipped: boolean;
  matched: boolean;
};

function buildDeck(items: MemoryCardItem[]): Face[] {
  const cards: Face[] = [];
  for (const item of items) {
    cards.push({
      key: `${item.id}-a`,
      pairId: item.id,
      item,
      flipped: false,
      matched: false,
    });
    cards.push({
      key: `${item.id}-b`,
      pairId: item.id,
      item,
      flipped: false,
      matched: false,
    });
  }
  for (let i = cards.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [cards[i], cards[j]] = [cards[j], cards[i]];
  }
  return cards;
}

export function MemoryView() {
  const session = useCatalogSession();
  const [cardCount, setCardCount] = useState<MemoryCardCount>(12);
  const [poolId, setPoolId] = useState<MemoryPoolId>("highlights");
  const [pool, setPool] = useState<MemoryCardItem[]>([]);
  const [cards, setCards] = useState<Face[]>([]);
  const [openKeys, setOpenKeys] = useState<string[]>([]);
  const openKeysRef = useRef<string[]>([]);
  const cardsRef = useRef<Face[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const locked = !isFreeMemoryCount(cardCount) || !isFreeMemoryPool(poolId);

  const loadPool = useCallback(async () => {
    setPending(true);
    setError(null);
    try {
      const speciesIds =
        poolId === "bookmark" && session.bookmark
          ? [session.bookmark.speciesId]
          : poolId === "wishlist"
            ? session.wishlistIds
            : undefined;
      const result = await fetchCatalogSearch({
        scope: session.stream.scope,
        search: {
          ...session.effectiveSearch,
          photoOnly: true,
          traitMode: "strict",
          speciesIds,
        },
        page: 1,
        pageSize: 48,
        language: session.stream.language,
      });
      setPool(toMemoryItems(result.items));
    } catch (err) {
      setPool([]);
      setError(err instanceof Error ? err.message : "Memory-Pool konnte nicht geladen werden");
    } finally {
      setPending(false);
    }
  }, [
    poolId,
    session.bookmark,
    session.effectiveSearch,
    session.stream.language,
    session.stream.scope,
    session.wishlistIds,
  ]);

  useEffect(() => {
    if (!session.hydrated) return;
    void loadPool();
  }, [loadPool, session.hydrated]);

  function startRound(nextCount = cardCount) {
    const round = pickMemoryRound(pool, nextCount);
    const deck = buildDeck(round);
    cardsRef.current = deck;
    openKeysRef.current = [];
    setCards(deck);
    setOpenKeys([]);
  }

  function flip(key: string) {
    if (locked || openKeysRef.current.length >= 2) return;
    const current = cardsRef.current.find((card) => card.key === key);
    if (!current || current.flipped || current.matched) return;
    const nextOpen = [...openKeysRef.current, key];
    const next = cardsRef.current.map((card) =>
      card.key === key ? { ...card, flipped: true } : card,
    );
    openKeysRef.current = nextOpen;
    cardsRef.current = next;
    setOpenKeys(nextOpen);
    setCards(next);
    if (nextOpen.length !== 2) return;
    const [a, b] = nextOpen.map((id) => next.find((card) => card.key === id)!);
    if (a.pairId === b.pairId) {
      session.setActiveSpeciesId(a.pairId);
      window.setTimeout(() => {
        const matched = cardsRef.current.map((card) =>
          card.pairId === a.pairId ? { ...card, matched: true } : card,
        );
        cardsRef.current = matched;
        openKeysRef.current = [];
        setCards(matched);
        setOpenKeys([]);
      }, 280);
      return;
    }
    window.setTimeout(() => {
      const hidden = cardsRef.current.map((card) =>
        nextOpen.includes(card.key) ? { ...card, flipped: false } : card,
      );
      cardsRef.current = hidden;
      openKeysRef.current = [];
      setCards(hidden);
      setOpenKeys([]);
    }, 700);
  }

  const matchedItem = useMemo(() => {
    const matched = cards.find((card) => card.matched);
    return matched?.item ?? null;
  }, [cards]);

  const lastMatched = cards.filter((card) => card.matched).at(-1)?.item ?? matchedItem;

  return (
    <main className={styles.page}>
      <header className={styles.head}>
        <h1 className={styles.title}>Memory</h1>
        <p className={styles.lead}>
          Kartenmenge und Pool wählen. Nach einem Treffer öffnet der Link die Buchseite.
        </p>
      </header>

      <div className={styles.controls}>
        <fieldset className={styles.group}>
          <legend>Karten</legend>
          {MEMORY_CARD_COUNTS.map((count) => (
            <button
              key={count}
              type="button"
              className={`${styles.chip} ${cardCount === count ? styles.chipOn : ""}`}
              onClick={() => setCardCount(count)}
            >
              {count}
            </button>
          ))}
        </fieldset>
        <fieldset className={styles.group}>
          <legend>Pool</legend>
          {(
            [
              ["highlights", "Katalog-Highlights"],
              ["bookmark", "Lesezeichen"],
              ["wishlist", "Wunschliste"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={`${styles.chip} ${poolId === id ? styles.chipOn : ""}`}
              onClick={() => setPoolId(id)}
            >
              {label}
            </button>
          ))}
        </fieldset>
        <button
          type="button"
          className={styles.start}
          disabled={pending || locked || pool.length === 0}
          onClick={() => startRound()}
        >
          Runde starten
        </button>
      </div>

      {locked && (
        <ProHint
          compact
          feature={
            !isFreeMemoryCount(cardCount)
              ? "Memory mit 24, 36 oder 48 Karten"
              : "Memory aus Lesezeichen oder Wunschliste"
          }
        />
      )}

      {poolId === "wishlist" && session.wishlistIds.length === 0 && (
        <p className={styles.lead}>Die Wunschliste ist noch leer.</p>
      )}
      {poolId === "bookmark" && !session.bookmark && (
        <p className={styles.lead}>Es ist noch kein Lesezeichen gesetzt.</p>
      )}
      {error && <p className={styles.error}>{error}</p>}

      <div className={styles.grid}>
        {cards.map((card) => {
          const open = card.flipped || card.matched;
          const src =
            fruitMediaDisplayUrl(card.item.photoUrl, "thumb") ?? card.item.photoUrl;
          return (
            <button
              key={card.key}
              type="button"
              className={`${styles.card} ${open ? styles.cardOpen : ""}`}
              onClick={() => flip(card.key)}
              aria-label={open ? card.item.scientificName : "Verdeckte Memory-Karte"}
            >
              {open ? (
                <>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={src} alt={card.item.scientificName} />
                  <span>{card.item.vernacularName || card.item.scientificName}</span>
                </>
              ) : (
                <span>Fruitimap</span>
              )}
            </button>
          );
        })}
      </div>

      {lastMatched && (
        <p className={styles.openBook}>
          <Link
            href={`/frucht-buch/${lastMatched.id}`}
            onClick={() => session.setActiveSpeciesId(lastMatched.id)}
          >
            Im Buch öffnen
          </Link>
          {" · "}
          {lastMatched.scientificName}
        </p>
      )}
    </main>
  );
}
