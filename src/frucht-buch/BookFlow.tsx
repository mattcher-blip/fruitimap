"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent, type PointerEvent } from "react";
import { useRouter } from "next/navigation";
import { fetchBookMeta, fetchBookPage, fetchScopeCounts, fetchSteckbrief } from "@/lib/catalog/client";
import { bookCopy } from "@/lib/book-copy";
import { bookPageHref, withBookLanguage } from "@/lib/book-pages";
import type { BookLeafMeta, GenusOutlookPayload } from "@/lib/catalog/types";
import type { SpeciesSteckbrief } from "@/lib/species";
import { useCatalogSession } from "@/components/CatalogSession";
import { BookCover } from "./BookCover";
import { BookFrontMatter } from "./BookFrontMatter";
import { BookReader } from "./BookReader";
import {
  dampedDragX,
  isHorizontalLock,
  isHorizontalSwipe,
  isVerticalGesture,
} from "./page-swipe";
import {
  readLastPage,
  type FrontPage,
} from "./book-storage";
import styles from "./book.module.css";
import readerStyles from "./book-reader.module.css";

function bookPageHrefFront(language: string) {
  return withBookLanguage("/frucht-buch", language);
}

const FRONT_PAGES: FrontPage[] = ["widmung", "einleitung", "sprung"];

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
  const [stage, setStage] = useState<"cover" | FrontPage | "leaf">(
    start === "leaf" ? "leaf" : "cover",
  );
  const [frontPage, setFrontPage] = useState<FrontPage>("widmung");
  const [leaf, setLeaf] = useState<LeafState | null>(
    initialMeta
      ? { data: initialData, outlook: initialOutlook, meta: initialMeta }
      : null,
  );
  const [speciesCount, setSpeciesCount] = useState<number | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [jump, setJump] = useState(
    initialMeta?.pageNumber ? String(Math.max(initialMeta.pageNumber, 1)) : "1",
  );
  const [lastPage, setLastPage] = useState<ReturnType<typeof readLastPage>>(null);
  const handlePageChange = useCallback((pageNumber: number) => {
    setJump(String(Math.max(pageNumber, 1)));
  }, []);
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

  useEffect(() => {
    setLastPage(readLastPage());
    fetchScopeCounts()
      .then((counts) => setSpeciesCount(counts.fruits))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!initialMeta) return;
    setLeaf({
      data: initialData,
      outlook: initialOutlook,
      meta: initialMeta,
    });
    setStage("leaf");
    setJump(String(Math.max(initialMeta.pageNumber, 1)));
  }, [initialData, initialMeta, initialOutlook]);

  const openLeaf = useCallback(
    async (speciesId: string) => {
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
        setStage("leaf");
        setJump(String(Math.max(meta.pageNumber, 1)));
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
    [router, session],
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
        await openLeaf(ref.speciesId);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : bookCopy(session.stream.language).jumpError,
        );
        setPending(false);
      }
    },
    [openLeaf, session],
  );

  function goFront(next: FrontPage) {
    setFrontPage(next);
    setStage(next);
    router.replace(bookPageHrefFront(session.stream.language));
  }

  function goCover() {
    setStage("cover");
    router.replace(bookPageHrefFront(session.stream.language));
  }

  function goNextFromFront() {
    const index = FRONT_PAGES.indexOf(frontPage);
    if (index < FRONT_PAGES.length - 1) {
      goFront(FRONT_PAGES[index + 1]);
      return;
    }
    void openPage(1);
  }

  function goPrevFromFront() {
    const index = FRONT_PAGES.indexOf(frontPage);
    if (index <= 0) {
      goCover();
      return;
    }
    goFront(FRONT_PAGES[index - 1]);
  }

  function onJump(event: FormEvent) {
    event.preventDefault();
    const page = Number(jump);
    if (!Number.isFinite(page) || page < 1) return;
    void openPage(page);
  }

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
    if (stage === "cover") {
      if (dx < 0) goFront("widmung");
      return;
    }
    if (dx > 0) goPrevFromFront();
    else if (dx < 0) goNextFromFront();
  }

  async function openLeafByName() {
    setPending(true);
    try {
      const { fetchCatalogSearch } = await import("@/lib/catalog/client");
      const result = await fetchCatalogSearch({
        scope: "fruits",
        search: { query: "Pouteria caimito", filters: {} },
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
      {stage !== "leaf" ? (
        <form className={readerStyles.jumpForm} onSubmit={onJump}>
          <label className={readerStyles.jumpLabel}>
            {copy.page}
            <input
              className={readerStyles.jumpInput}
              inputMode="numeric"
              value={jump}
              onChange={(event) => setJump(event.target.value)}
              aria-label={copy.pageNumber}
            />
          </label>
          <button type="submit" className={readerStyles.navBtn} disabled={pending}>
            {copy.jump}
          </button>
        </form>
      ) : null}

      {error && <p className={readerStyles.error}>{error}</p>}

      {stage === "cover" && (
        <main>
          <BookCover
            speciesCount={speciesCount}
            samplePending={pending}
            language={session.stream.language}
            onOpen={() => goFront("widmung")}
            onSearch={() =>
              router.push(withBookLanguage("/frucht-buch?inhalt=1", session.stream.language))
            }
            onOpenSample={() => {
              void openLeafByName();
            }}
          />
        </main>
      )}

      {stage !== "cover" && stage !== "leaf" && (
        <main>
          <BookFrontMatter
            page={frontPage}
            onPageChange={goFront}
            bookmark={session.bookmark}
            lastPage={lastPage}
            speciesCount={speciesCount}
            samplePending={pending}
            sort={session.stream.sort}
            language={session.stream.language}
            scope={session.stream.scope}
            search={session.effectiveSearch}
            onSortChange={(sort) =>
              session.setStream((prev) => ({ ...prev, sort }))
            }
            onOpenCatalog={() =>
              router.push(withBookLanguage("/frucht-buch?inhalt=1", session.stream.language))
            }
            onOpenSample={() => {
              void openLeafByName();
            }}
            onCloseCover={goCover}
            onJumpToPage={(pageNumber) => void openPage(pageNumber)}
            onJumpToSpecies={(speciesId) => void openLeaf(speciesId)}
          />
        </main>
      )}

      {stage === "leaf" && leaf && (
        <BookReader
          initialData={leaf.data}
          initialOutlook={leaf.outlook}
          initialMeta={leaf.meta}
          initialLanguage={initialLanguage ?? session.stream.language}
          onLeaveToFront={() => goFront("sprung")}
          onPageChange={handlePageChange}
        />
      )}

      {stage !== "leaf" && (
        <div className={styles.pageNav}>
          <button
            type="button"
            className={styles.navBtn}
            onClick={() => {
              if (stage === "cover") return;
              goPrevFromFront();
            }}
            disabled={stage === "cover" || pending}
          >
            {copy.back}
          </button>
          <button
            type="button"
            className={styles.navBtn}
            onClick={() => {
              if (stage === "cover") goFront("widmung");
              else goNextFromFront();
            }}
            disabled={pending}
          >
            {copy.next}
          </button>
        </div>
      )}
    </div>
  );
}
