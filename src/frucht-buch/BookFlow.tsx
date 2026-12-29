"use client";

import { useCallback, useEffect, useRef, useState, type PointerEvent } from "react";
import { useRouter } from "next/navigation";
import { fetchBookMeta, fetchBookPage, fetchBookStream, fetchSteckbrief } from "@/lib/catalog/client";
import { bookCopy } from "@/lib/book-copy";
import { bookPageHref, isBookCoverId, isGenusOutlookId, withBookLanguage } from "@/lib/book-pages";
import type { BookLeafMeta, GenusOutlookPayload } from "@/lib/catalog/types";
import type { SpeciesSteckbrief } from "@/lib/species";
import { useCatalogSession } from "@/components/CatalogSession";
import { BOOK_OPEN_FILTERS_KEY, subscribeBookFilters } from "./book-storage";
import { BookCover } from "./BookCover";
import { BookReader } from "./BookReader";
import {
  dampedDragX,
  isHorizontalLock,
  isHorizontalSwipe,
  isVerticalGesture,
} from "./page-swipe";
import styles from "./book.module.css";
import readerStyles from "./book-reader.module.css";

type BookFlowProps = {
  start?: "cover" | "leaf";
  initialData?: SpeciesSteckbrief;
  initialOutlook?: GenusOutlookPayload;
  initialMeta?: BookLeafMeta;
  initialLanguage?: string;
};

type LeafState = {
  data?: SpeciesSteckbrief;
  outlook?: GenusOutlookPayload;
  meta: BookLeafMeta;
};

export function BookFlow({
  start = "cover",
  initialData,
  initialOutlook,
  initialMeta,
  initialLanguage,
}: BookFlowProps) {
  const router = useRouter();
  const session = useCatalogSession();
  const [stage, setStage] = useState<"cover" | "leaf">(
    start === "leaf" ? "leaf" : "cover",
  );
  const [leaf, setLeaf] = useState<LeafState | null>(
    initialMeta
      ? { data: initialData, outlook: initialOutlook, meta: initialMeta }
      : null,
  );
  const [pageCount, setPageCount] = useState<number | null>(
    initialMeta?.pageCount ?? null,
  );
  const [speciesCount, setSpeciesCount] = useState<number | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const startX = useRef<number | null>(null);
  const startY = useRef<number | null>(null);
  const axisLock = useRef<"x" | "y" | null>(null);
  const dragXRef = useRef(0);
  const dragYRef = useRef(0);
  const lastMoveX = useRef(0);
  const lastMoveT = useRef(0);
  const velocityX = useRef(0);
  const [dragX, setDragX] = useState(0);
  const [dragging, setDragging] = useState(false);

  const refreshPageCount = useCallback(async () => {
    try {
      const stream = await fetchBookStream({
        scope: session.stream.scope,
        search: session.effectiveSearch,
        sort: session.stream.sort,
        language: session.stream.language,
      });
      setPageCount(stream.ids.length + 1);
      setSpeciesCount(stream.ids.filter((id) => !isGenusOutlookId(id)).length);
    } catch {
      setPageCount(null);
      setSpeciesCount(null);
    }
  }, [session.effectiveSearch, session.stream.language, session.stream.scope, session.stream.sort]);

  useEffect(() => {
    if (!session.hydrated) return;
    void refreshPageCount();
  }, [refreshPageCount, session.hydrated]);

  useEffect(() => {
    if (!initialMeta) return;
    setLeaf({
      data: initialData,
      outlook: initialOutlook,
      meta: initialMeta,
    });
    setStage("leaf");
    setPageCount(initialMeta.pageCount);
  }, [initialData, initialMeta, initialOutlook]);

  const goCover = useCallback(() => {
    setStage("cover");
    setLeaf(null);
    const href = withBookLanguage("/frucht-buch", session.stream.language);
    window.history.replaceState(window.history.state, "", href);
    router.replace(href, { scroll: false });
  }, [router, session.stream.language]);

  const openLeaf = useCallback(
    async (speciesId: string) => {
      if (isBookCoverId(speciesId)) {
        goCover();
        return;
      }
      setPending(true);
      setError(null);
      try {
        const [steckbrief, meta] = await Promise.all([
          fetchSteckbrief(speciesId, { locale: session.stream.language }),
          fetchBookMeta({
            speciesId,
            scope: session.stream.scope,
            search: session.effectiveSearch,
            sort: session.stream.sort,
            language: session.stream.language,
          }),
        ]);
        setLeaf({
          data: steckbrief.data,
          meta: {
            pageNumber: meta.pageNumber,
            pageCount: meta.pageCount,
            prevId: meta.prevId,
            nextId: meta.nextId,
          },
        });
        setPageCount(meta.pageCount);
        setStage("leaf");
        session.setActiveSpeciesId(speciesId);
        const href = bookPageHref(speciesId, session.stream.language);
        window.history.replaceState(window.history.state, "", href);
        router.replace(href, { scroll: false });
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : bookCopy(session.stream.language).loadPageError,
        );
      } finally {
        setPending(false);
      }
    },
    [goCover, router, session],
  );

  const openPage = useCallback(
    async (pageNumber: number) => {
      setPending(true);
      setError(null);
      try {
        const ref = await fetchBookPage(pageNumber, session.stream.scope !== "all", {
          scope: session.stream.scope,
          search: session.effectiveSearch,
          sort: session.stream.sort,
          language: session.stream.language,
        });
        if (ref.kind === "cover" || isBookCoverId(ref.speciesId)) {
          goCover();
          setPending(false);
          return;
        }
        await openLeaf(ref.speciesId);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : bookCopy(session.stream.language).jumpError,
        );
        setPending(false);
      }
    },
    [goCover, openLeaf, session],
  );

  useEffect(() => {
    return subscribeBookFilters(() => {
      if (stage !== "cover") return;
      window.sessionStorage.setItem(BOOK_OPEN_FILTERS_KEY, "1");
      void openPage(2);
    });
  }, [openPage, stage]);

  function resetCoverSwipe() {
    startX.current = null;
    startY.current = null;
    axisLock.current = null;
    dragXRef.current = 0;
    dragYRef.current = 0;
    velocityX.current = 0;
    setDragging(false);
    setDragX(0);
  }

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (stage === "leaf") return;
    const target = event.target as HTMLElement;
    if (target.closest("input, textarea, button, a, summary, select")) return;
    startX.current = event.clientX;
    startY.current = event.clientY;
    axisLock.current = null;
    dragXRef.current = 0;
    dragYRef.current = 0;
    lastMoveX.current = event.clientX;
    lastMoveT.current = event.timeStamp;
    velocityX.current = 0;
    setDragging(false);
    setDragX(0);
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    if (stage === "leaf" || startX.current == null || startY.current == null) return;
    const dx = event.clientX - startX.current;
    const dy = event.clientY - startY.current;
    dragYRef.current = dy;
    if (!axisLock.current) {
      if (isVerticalGesture(dx, dy)) {
        axisLock.current = "y";
        setDragging(false);
        setDragX(0);
        return;
      }
      if (!isHorizontalLock(dx, dy)) return;
      axisLock.current = "x";
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {
        // Capture can fail for synthetic or already-released pointers.
      }
      setDragging(true);
    }
    if (axisLock.current !== "x") return;
    event.preventDefault();
    const dt = Math.max(1, event.timeStamp - lastMoveT.current);
    velocityX.current = (event.clientX - lastMoveX.current) / dt;
    lastMoveX.current = event.clientX;
    lastMoveT.current = event.timeStamp;
    dragXRef.current = dx;
    setDragX(dampedDragX(dx));
  }

  function onPointerUp() {
    if (stage === "leaf" || startX.current == null) return;
    const dx = dragXRef.current;
    const dy = dragYRef.current;
    const swiped =
      axisLock.current === "x" && isHorizontalSwipe(dx, dy, velocityX.current);
    startX.current = null;
    startY.current = null;
    axisLock.current = null;
    dragXRef.current = 0;
    dragYRef.current = 0;
    velocityX.current = 0;
    setDragging(false);
    setDragX(0);
    if (!swiped) return;
    if (dx < 0) void openPage(2);
  }

  async function openLeafByName() {
    setPending(true);
    try {
      const { fetchCatalogSearch } = await import("@/lib/catalog/client");
      const result = await fetchCatalogSearch({
        scope: "fruits",
        search: { query: "Pouteria caimito", filters: {}, hideExcluded: true },
        page: 1,
        pageSize: 8,
        language: session.stream.language,
      });
      const hit =
        result.items.find((item) => item.scientificName === "Pouteria caimito") ??
        result.items[0];
      if (hit) await openLeaf(hit.id);
    } finally {
      setPending(false);
    }
  }

  const copy = bookCopy(session.stream.language);

  return (
    <div
      className={
        dragging ? `${readerStyles.reader} ${readerStyles.trackDragging}` : readerStyles.reader
      }
      data-book-reader=""
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={resetCoverSwipe}
      style={
        stage === "leaf"
          ? undefined
          : {
              transform: `translateX(${dragX}px)`,
              transition: dragging ? "none" : "transform 0.22s ease",
            }
      }
    >
      {error && <p className={readerStyles.error}>{error}</p>}

      {stage === "cover" && (
        <main>
          <BookCover
            speciesCount={speciesCount}
            pageNumber={1}
            pageCount={pageCount}
            samplePending={pending}
            language={session.stream.language}
            onOpen={() => void openPage(2)}
            onSearch={() =>
              router.push(withBookLanguage("/frucht-buch?inhalt=1", session.stream.language))
            }
            onOpenSample={() => {
              void openLeafByName();
            }}
          />
        </main>
      )}

      {stage === "leaf" && leaf && (
        <BookReader
          initialData={leaf.data}
          initialOutlook={leaf.outlook}
          initialMeta={leaf.meta}
          initialLanguage={initialLanguage ?? session.stream.language}
          onLeaveToCover={goCover}
        />
      )}

      {stage !== "leaf" && (
        <div className={styles.pageNav}>
          <button
            type="button"
            className={styles.navBtn}
            disabled
          >
            {copy.back}
          </button>
          <button
            type="button"
            className={styles.navBtn}
            onClick={() => void openPage(2)}
            disabled={pending}
          >
            {copy.next}
          </button>
        </div>
      )}
    </div>
  );
}
