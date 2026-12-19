"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type PointerEvent,
} from "react";
import { useRouter } from "next/navigation";
import { fetchBookPage, fetchSteckbrief } from "@/lib/catalog/client";
import type { BookLeafMeta } from "@/lib/catalog/types";
import type { SpeciesSteckbrief } from "@/lib/species";
import { ArtSteckbrief } from "./ArtSteckbrief";
import { BookReaderContext } from "./BookReaderContext";
import { writeLastPage } from "./book-storage";
import styles from "./book-reader.module.css";

type LeafBundle = {
  data: SpeciesSteckbrief;
  meta: BookLeafMeta;
};

type BookReaderProps = {
  initialData: SpeciesSteckbrief;
  initialMeta: BookLeafMeta;
};

function fruitLeafOf(data: SpeciesSteckbrief): boolean {
  return data.profile.used_parts.some((part) => {
    const n = part.toLowerCase();
    return n === "fruit" || n === "fruits";
  });
}

export function BookReader({ initialData, initialMeta }: BookReaderProps) {
  const router = useRouter();
  const cache = useRef(new Map<string, LeafBundle>());
  const startX = useRef<number | null>(null);
  const dragXRef = useRef(0);
  const ssrSpeciesId = useRef(initialData.species.id);
  const [current, setCurrent] = useState<LeafBundle>({
    data: initialData,
    meta: initialMeta,
  });
  const [prev, setPrev] = useState<LeafBundle | null>(null);
  const [next, setNext] = useState<LeafBundle | null>(null);
  const [jump, setJump] = useState(String(initialMeta.pageNumber));
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragX, setDragX] = useState(0);

  const remember = useCallback((bundle: LeafBundle) => {
    cache.current.set(bundle.data.species.id, bundle);
  }, []);

  const loadLeaf = useCallback(
    async (speciesId: string): Promise<LeafBundle> => {
      const hit = cache.current.get(speciesId);
      if (hit) return hit;
      const result = await fetchSteckbrief(speciesId);
      const bundle = { data: result.data, meta: result.meta };
      remember(bundle);
      return bundle;
    },
    [remember],
  );

  const showLeaf = useCallback(
    async (speciesId: string) => {
      setPending(true);
      setError(null);
      try {
        if (speciesId === current.data.species.id) {
          setDragX(0);
          return;
        }
        const bundle = await loadLeaf(speciesId);
        setCurrent(bundle);
        setJump(String(bundle.meta.pageNumber));
        window.history.replaceState(null, "", `/frucht-buch/${speciesId}`);
        writeLastPage({
          speciesId,
          scientificName: bundle.data.species.scientific_name,
          pageNumber: bundle.meta.pageNumber,
        });
      } catch (err) {
        setError(err instanceof Error ? err.message : "Seite konnte nicht geladen werden");
      } finally {
        setPending(false);
        setDragX(0);
      }
    },
    [current.data.species.id, loadLeaf],
  );

  const readerNav = useMemo(
    () => ({
      jumpToSpecies: (speciesId: string) => {
        void showLeaf(speciesId);
      },
    }),
    [showLeaf],
  );

  useEffect(() => {
    remember({ data: initialData, meta: initialMeta });
    writeLastPage({
      speciesId: initialData.species.id,
      scientificName: initialData.species.scientific_name,
      pageNumber: initialMeta.pageNumber,
    });
  }, [initialData, initialMeta, remember]);

  useEffect(() => {
    if (ssrSpeciesId.current === initialData.species.id) return;
    ssrSpeciesId.current = initialData.species.id;
    const bundle = { data: initialData, meta: initialMeta };
    remember(bundle);
    setCurrent(bundle);
    setJump(String(initialMeta.pageNumber));
  }, [initialData, initialMeta, remember]);

  useEffect(() => {
    let cancelled = false;
    async function prefetch() {
      const prevId = current.meta.prevId;
      const nextId = current.meta.nextId;
      const [prevLeaf, nextLeaf] = await Promise.all([
        prevId ? loadLeaf(prevId).catch(() => null) : Promise.resolve(null),
        nextId ? loadLeaf(nextId).catch(() => null) : Promise.resolve(null),
      ]);
      if (cancelled) return;
      setPrev(prevLeaf);
      setNext(nextLeaf);
      const keep = new Set(
        [current.data.species.id, prevId, nextId].filter(Boolean) as string[],
      );
      for (const key of cache.current.keys()) {
        if (!keep.has(key)) cache.current.delete(key);
      }
    }
    void prefetch();
    return () => {
      cancelled = true;
    };
  }, [current, loadLeaf]);

  useEffect(() => {
    const onPop = () => {
      const id = window.location.pathname.split("/").pop();
      if (id && id !== current.data.species.id) void showLeaf(id);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [current.data.species.id, showLeaf]);

  function goPrev() {
    if (current.meta.prevId) void showLeaf(current.meta.prevId);
  }

  function goNext() {
    if (current.meta.nextId) void showLeaf(current.meta.nextId);
  }

  async function onJump(event: FormEvent) {
    event.preventDefault();
    const page = Number(jump);
    if (!Number.isFinite(page)) return;
    setPending(true);
    setError(null);
    try {
      const ref = await fetchBookPage(page, fruitLeafOf(current.data));
      await showLeaf(ref.speciesId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Seitensprung fehlgeschlagen");
      setPending(false);
    }
  }

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    const target = event.target as HTMLElement;
    if (target.closest("input, textarea, button, a, summary, select")) return;
    startX.current = event.clientX;
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    if (startX.current == null) return;
    const dx = event.clientX - startX.current;
    dragXRef.current = dx;
    setDragX(dx);
  }

  function onPointerUp() {
    if (startX.current == null) return;
    const dx = dragXRef.current;
    startX.current = null;
    dragXRef.current = 0;
    if (dx > 70) goPrev();
    else if (dx < -70) goNext();
    else setDragX(0);
  }

  return (
    <BookReaderContext.Provider value={readerNav}>
      <div className={styles.reader}>
        <div className={styles.toolbar}>
          <button
            type="button"
            className={styles.navBtn}
            disabled={!current.meta.prevId || pending}
            onClick={goPrev}
          >
            Zurück
          </button>
          <form className={styles.jumpForm} onSubmit={(e) => void onJump(e)}>
            <label className={styles.jumpLabel}>
              Seite
              <input
                className={styles.jumpInput}
                inputMode="numeric"
                value={jump}
                onChange={(e) => setJump(e.target.value)}
                aria-label="Seitenzahl"
              />
            </label>
            <button type="submit" className={styles.navBtn} disabled={pending}>
              Springen
            </button>
          </form>
          <button
            type="button"
            className={styles.navBtn}
            onClick={() => router.push("/frucht-buch?inhalt=1")}
          >
            Inhalt
          </button>
          <button
            type="button"
            className={styles.navBtn}
            disabled={!current.meta.nextId || pending}
            onClick={goNext}
          >
            Weiter
          </button>
        </div>

        {error && <p className={styles.error}>{error}</p>}

        <div
          className={styles.stage}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={() => {
            startX.current = null;
            dragXRef.current = 0;
            setDragX(0);
          }}
        >
          <div
            className={styles.track}
            style={{ transform: `translateX(${dragX}px)` }}
          >
            {prev && (
              <div className={`${styles.slot} ${styles.slotSide}`} aria-hidden>
                <ArtSteckbrief
                  data={prev.data}
                  meta={prev.meta}
                  interactive={false}
                />
              </div>
            )}
            <div className={styles.slot}>
              <ArtSteckbrief
                data={current.data}
                meta={current.meta}
                onPrev={goPrev}
                onNext={goNext}
              />
            </div>
            {next && (
              <div className={`${styles.slot} ${styles.slotSide}`} aria-hidden>
                <ArtSteckbrief
                  data={next.data}
                  meta={next.meta}
                  interactive={false}
                />
              </div>
            )}
          </div>
        </div>
      </div>
    </BookReaderContext.Provider>
  );
}
