"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { createPortal } from "react-dom";
import {
  Suspense,
  useEffect,
  useRef,
  useState,
  useTransition,
} from "react";
import { BookThemeToggle } from "./BookThemeToggle";
import { LanguageSwitcherGate } from "./LanguageSwitcherGate";
import { BookSortSelect } from "@/frucht-buch/BookSortSelect";
import {
  BOOK_OPEN_FILTERS_KEY,
  readBookmark,
  readLastPage,
  requestBookExclude,
  requestBookFilters,
  requestBookMediaRefresh,
  subscribeBookMediaRefreshState,
} from "@/frucht-buch/book-storage";
import { VernacularSuggestField } from "./VernacularSuggestField";
import { useCatalogSessionOptional } from "./CatalogSession";
import { catalogViewHref } from "@/lib/catalog-view";
import { fetchCatalogSearch } from "@/lib/catalog/client";
import {
  bookPageHref,
  genusOutlookId,
  isBookCoverId,
  isGenusOutlookId,
  leafIdFromPath,
  withBookLanguage,
} from "@/lib/book-pages";
import { bookSortShowsGenusOutlook, getGenusCoverage } from "@/lib/genus-coverage";
import { useAppLocale } from "@/lib/use-app-locale";
import type { VernacularSuggestHit } from "@/lib/catalog/types";
import styles from "./AppNav.module.css";

function resetHorizontalScroll() {
  window.scrollTo({ left: 0 });
  document.documentElement.scrollLeft = 0;
  document.body.scrollLeft = 0;
  document
    .querySelectorAll<HTMLElement>(
      "[data-book-reader], [data-book-stage], [data-book-track]",
    )
    .forEach((node) => {
      node.scrollLeft = 0;
    });
}

function scheduleHorizontalScrollReset() {
  resetHorizontalScroll();
  window.requestAnimationFrame(() => {
    resetHorizontalScroll();
    window.setTimeout(resetHorizontalScroll, 80);
    window.setTimeout(resetHorizontalScroll, 320);
  });
}

function FruitSignet({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 32 32"
      width="28"
      height="28"
      aria-hidden
    >
      <path
        d="M16 4.2c.6 0 1.1.2 1.5.6.3.3.5.7.6 1.2.5-.15 1-.2 1.5-.15.9.1 1.7.55 2.3 1.25.7.8 1.05 1.85.95 2.9-.08.85-.4 1.65-.9 2.3 1.1.55 1.95 1.5 2.35 2.7.45 1.35.3 2.85-.4 4.05-.85 1.45-2.25 2.4-3.85 2.7.35 1.35.2 2.8-.5 4-.75 1.3-2 2.25-3.45 2.65-.55.15-1.1.2-1.65.15-.55.05-1.1 0-1.65-.15-1.45-.4-2.7-1.35-3.45-2.65-.7-1.2-.85-2.65-.5-4-1.6-.3-3-1.25-3.85-2.7-.7-1.2-.85-2.7-.4-4.05.4-1.2 1.25-2.15 2.35-2.7-.5-.65-.82-1.45-.9-2.3-.1-1.05.25-2.1.95-2.9.6-.7 1.4-1.15 2.3-1.25.5-.05 1 0 1.5.15.1-.5.3-.9.6-1.2.4-.4.9-.6 1.5-.6Z"
        fill="currentColor"
      />
      <path
        d="M16 2.8c.35 0 .65.2.8.5.4.85.55 1.8.4 2.7-.25.05-.5.12-.75.22-.25-.9-.45-1.85-.55-2.75.05-.4.35-.67.7-.67Z"
        fill="#86efac"
      />
      <circle cx="12.2" cy="14.5" r="1.15" fill="#fff7ed" opacity="0.55" />
    </svg>
  );
}

function TrashGlyph() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
      <path
        d="M5 7h14M9.5 7V5.6A1.6 1.6 0 0 1 11.1 4h1.8A1.6 1.6 0 0 1 14.5 5.6V7M8 7l.7 12.1A1.5 1.5 0 0 0 10.2 20.5h3.6a1.5 1.5 0 0 0 1.5-1.4L16 7"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function readerSpeciesId(pathname: string): string | null {
  const id = leafIdFromPath(pathname);
  if (!id || isBookCoverId(id) || isGenusOutlookId(id)) return null;
  if (id === "notizblock" || id === "wunschliste") return null;
  return id;
}

function SearchGlyph() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
      <circle cx="11" cy="11" r="6.2" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <path d="M16 16.4 20.2 20.6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function MediaRefreshGlyph() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
      <rect
        x="3.2"
        y="5.4"
        width="13.2"
        height="10.4"
        rx="1.4"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
      />
      <circle cx="7.1" cy="9" r="1.15" fill="currentColor" />
      <path
        d="M5.4 14.2 8 11.2l2.1 2.3 1.7-1.8 2.4 2.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M16.1 7.2a4.4 4.4 0 0 1 4.7 3.6"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
      <path
        d="M20.9 8.2 20.8 11l-2.6-.7"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M19.8 16.6a4.4 4.4 0 0 1-4.7-3.6"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
      <path
        d="M15 15.6 15.1 12.8l2.6.7"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function MenuGlyph() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
      <path d="M5 7h14M5 12h14M5 17h14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

function hrefForSuggestHit(
  hit: VernacularSuggestHit,
  view: "book" | "map" | "gallery" | "memory",
  language: string,
): string {
  const genusHit = hit.kind === "genus" || isGenusOutlookId(hit.species_id);
  if (genusHit) {
    const genus = hit.genus || hit.scientific_name;
    if (view === "book") {
      if (getGenusCoverage(genus)) {
        return bookPageHref(genusOutlookId(genus), language);
      }
      const params = new URLSearchParams();
      params.set("inhalt", "1");
      params.set("q", genus);
      return withBookLanguage(`/frucht-buch?${params.toString()}`, language);
    }
    const params = new URLSearchParams();
    params.set("q", genus);
    if (language) params.set("lang", language);
    const base = catalogViewHref(view, null, language).split("?")[0];
    return `${base}?${params.toString()}`;
  }
  return catalogViewHref(view, hit.species_id, language);
}

function HeaderSearch({
  overlay = false,
  autoFocus = false,
  onPicked,
}: {
  overlay?: boolean;
  autoFocus?: boolean;
  onPicked?: () => void;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const language = useAppLocale();
  const session = useCatalogSessionOptional();
  const [pending, startTransition] = useTransition();
  const urlQ = searchParams.get("q") ?? "";
  const [value, setValue] = useState(urlQ);
  const inputWrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setValue(urlQ);
  }, [urlQ]);

  useEffect(() => {
    if (!autoFocus) return;
    const input = inputWrapRef.current?.querySelector("input");
    input?.focus();
  }, [autoFocus]);

  function pushQuery(next: string) {
    const trimmed = next.trim();
    startTransition(() => {
      if (pathname === "/karte" || pathname.startsWith("/karte/")) {
        session?.setStream((prev) => ({
          ...prev,
          search: { ...prev.search, query: trimmed, speciesIds: undefined },
        }));
        const params = new URLSearchParams(searchParams.toString());
        if (trimmed) params.set("q", trimmed);
        else params.delete("q");
        const qs = params.toString();
        router.replace(qs ? `/karte?${qs}` : "/karte", { scroll: false });
        return;
      }
      if (pathname === "/galerie" || pathname.startsWith("/galerie/")) {
        session?.setStream((prev) => ({
          ...prev,
          search: { ...prev.search, query: trimmed, speciesIds: undefined },
        }));
        const params = new URLSearchParams(searchParams.toString());
        if (trimmed) params.set("q", trimmed);
        else params.delete("q");
        const qs = params.toString();
        router.replace(qs ? `/galerie?${qs}` : "/galerie", { scroll: false });
      }
    });
  }

  async function jumpBookGenus(hit: VernacularSuggestHit) {
    const genus = hit.genus || hit.scientific_name;
    const sort = session?.stream.sort;
    if (sort && bookSortShowsGenusOutlook(sort) && getGenusCoverage(genus)) {
      startTransition(() => {
        router.push(bookPageHref(genusOutlookId(genus), language));
      });
      return;
    }
    try {
      const result = await fetchCatalogSearch({
        scope: session?.stream.scope ?? "fruits",
        search: { query: genus, filters: {}, traitMode: "resilient" },
        page: 1,
        pageSize: 12,
        language,
      });
      const needle = genus.trim().toLowerCase();
      const match =
        result.items.find((item) => item.genus.trim().toLowerCase() === needle) ??
        result.items[0];
      if (match) {
        session?.setActiveSpeciesId(match.id);
        startTransition(() => {
          router.push(bookPageHref(match.id, language));
        });
        return;
      }
    } catch {
      // Fallback below keeps the book reachable if the lookup fails.
    }
    startTransition(() => {
      router.push(hrefForSuggestHit(hit, "book", language));
    });
  }

  function selectHit(hit: VernacularSuggestHit) {
    setValue(hit.kind === "genus" ? hit.genus : hit.scientific_name);
    if (hit.kind !== "genus" && !isGenusOutlookId(hit.species_id)) {
      session?.setActiveSpeciesId(hit.species_id);
    }
    const view = session?.view ?? "book";
    if (view === "book") {
      session?.setStream((prev) => ({
        ...prev,
        search: {
          query: "",
          filters: {},
          traitMode: prev.search.traitMode ?? "resilient",
        },
        bookmarkOnly: false,
        wishlistOnly: false,
      }));
      if (hit.kind === "genus" || isGenusOutlookId(hit.species_id)) {
        void jumpBookGenus(hit);
        onPicked?.();
        return;
      }
    }
    startTransition(() => {
      router.push(hrefForSuggestHit(hit, view, language));
    });
    onPicked?.();
  }

  return (
    <div
      ref={inputWrapRef}
      className={overlay ? `${styles.search} ${styles.searchOverlayField}` : styles.search}
    >
      <span className={styles.searchIcon} aria-hidden>
        ⌕
      </span>
      <VernacularSuggestField
        value={value}
        language={language}
        tone="header"
        allLanguages
        ariaLabel="Suche nach Arten und Trivialnamen"
        placeholder="Art, Trivialname, Gattung …"
        inputClassName={styles.searchInput}
        onChange={(next) => {
          setValue(next);
          pushQuery(next);
        }}
        onSelect={selectHit}
      />
      {pending ? <span className={styles.srOnly}>Suche läuft</span> : null}
    </div>
  );
}

function HeaderSearchGate(props: {
  overlay?: boolean;
  autoFocus?: boolean;
  onPicked?: () => void;
}) {
  return (
    <Suspense
      fallback={
        <div className={styles.search}>
          <span className={styles.searchIcon} aria-hidden>
            ⌕
          </span>
          <input
            className={styles.searchInput}
            placeholder="Art, Gattung, Familie, Land …"
            disabled
            aria-label="Suche wird geladen"
          />
        </div>
      }
    >
      <HeaderSearch {...props} />
    </Suspense>
  );
}

function BookNavMenu({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const pathname = usePathname();
  const language = useAppLocale();
  const session = useCatalogSessionOptional();
  const bookmark = session?.bookmark ?? readBookmark();
  const lastPage = readLastPage();
  const onReader = Boolean(
    pathname.startsWith("/frucht-buch/") &&
      pathname !== "/frucht-buch/notizblock" &&
      pathname !== "/frucht-buch/wunschliste",
  );

  function openFilters() {
    onClose();
    if (onReader) {
      requestBookFilters();
      return;
    }
    window.sessionStorage.setItem(BOOK_OPEN_FILTERS_KEY, "1");
    if (pathname === "/frucht-buch") {
      requestBookFilters();
      return;
    }
    router.push(withBookLanguage("/frucht-buch", language));
  }

  function jumpSpecies(speciesId: string) {
    onClose();
    router.push(bookPageHref(speciesId, language));
  }

  return (
    <div className={styles.menuScrim} onClick={onClose}>
      <div
        className={styles.menuPanel}
        role="dialog"
        aria-label="Menü"
        onClick={(event) => event.stopPropagation()}
      >
        {session ? (
          <BookSortSelect
            id="book-menu-sort"
            value={session.stream.sort}
            language={language}
            onChange={(sort) =>
              session.setStream((prev) => ({ ...prev, sort }))
            }
          />
        ) : null}
        <button type="button" className={styles.menuAction} onClick={openFilters}>
          Filter
        </button>
        {session ? (
          <>
            <label className={styles.menuCheck}>
              <input
                type="checkbox"
                checked={Boolean(session.stream.search.coreOnly)}
                onChange={(event) =>
                  session.setStream((prev) => ({
                    ...prev,
                    search: {
                      ...prev.search,
                      hideExcluded: true,
                      coreOnly: event.target.checked,
                    },
                  }))
                }
              />
              Nur Kern-Auswahl / ohne Platzhalter
            </label>
            <label className={styles.menuCheck}>
              <input
                type="checkbox"
                checked={Boolean(session.stream.search.reviewOnly)}
                onChange={(event) =>
                  session.setStream((prev) => ({
                    ...prev,
                    search: {
                      ...prev.search,
                      reviewOnly: event.target.checked,
                    },
                  }))
                }
              />
              Nur geprüfte Arten
            </label>
            <label className={styles.menuCheck}>
              <input
                type="checkbox"
                checked={Boolean(session.stream.search.mediaRefreshOnly)}
                onChange={(event) =>
                  session.setStream((prev) => ({
                    ...prev,
                    search: {
                      ...prev.search,
                      mediaRefreshOnly: event.target.checked,
                    },
                  }))
                }
              />
              Nur Arten mit Bild-Nacharbeit
            </label>
          </>
        ) : null}
        {lastPage ? (
          <button
            type="button"
            className={styles.menuAction}
            onClick={() => jumpSpecies(lastPage.speciesId)}
          >
            Zuletzt gelesen · {lastPage.scientificName}
          </button>
        ) : null}
        {bookmark ? (
          <button
            type="button"
            className={styles.menuAction}
            onClick={() => jumpSpecies(bookmark.speciesId)}
          >
            Lesezeichen · {bookmark.scientificName}
          </button>
        ) : null}
        <Link
          href={withBookLanguage("/frucht-buch", language)}
          className={styles.scanLink}
          onClick={onClose}
        >
          Cover · Seite 1
        </Link>
        <Link
          href={withBookLanguage("/frucht-buch?inhalt=1", language)}
          className={styles.scanLink}
          onClick={onClose}
        >
          Katalog
        </Link>
        <Link
          href={withBookLanguage("/frucht-buch/notizblock", language)}
          className={styles.scanLink}
          onClick={onClose}
        >
          Notizblock
        </Link>
        <Link
          href={withBookLanguage("/frucht-buch/wunschliste", language)}
          className={styles.scanLink}
          onClick={onClose}
        >
          Wunschliste
        </Link>
        <LanguageSwitcherGate />
        <Link href="/scanner" className={styles.scanLink} onClick={onClose}>
          Scan
        </Link>
      </div>
    </div>
  );
}

export function AppNav() {
  const pathname = usePathname();
  const speciesId = readerSpeciesId(pathname);
  const [searchOpen, setSearchOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [mediaRefreshOn, setMediaRefreshOn] = useState(false);

  function closeSearch() {
    setSearchOpen(false);
    scheduleHorizontalScrollReset();
  }

  useEffect(() => {
    return subscribeBookMediaRefreshState((markedId, marked) => {
      setMediaRefreshOn(Boolean(speciesId && markedId === speciesId && marked));
    });
  }, [speciesId]);

  useEffect(() => {
    setMediaRefreshOn(false);
  }, [speciesId]);

  useEffect(() => {
    if (!searchOpen && !menuOpen) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        if (searchOpen) closeSearch();
        setMenuOpen(false);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [searchOpen, menuOpen]);

  return (
    <header className={styles.header}>
      <div className={styles.inner}>
        <div className={styles.brandRow}>
          <Link href="/frucht-buch" className={styles.brand}>
            <FruitSignet className={styles.brandIcon} />
            <span className={styles.brandText}>Fruitimap</span>
          </Link>
          <div className={styles.mobileTools}>
            {speciesId ? (
              <button
                type="button"
                className={`${styles.iconBtn} ${styles.trashBtn}`}
                aria-label="Art ausblenden"
                onClick={() => {
                  setMenuOpen(false);
                  if (searchOpen) closeSearch();
                  requestBookExclude(speciesId);
                }}
              >
                <TrashGlyph />
              </button>
            ) : null}
            {speciesId ? (
              <button
                type="button"
                className={
                  mediaRefreshOn
                    ? `${styles.iconBtn} ${styles.mediaRefreshBtn} ${styles.mediaRefreshBtnOn}`
                    : `${styles.iconBtn} ${styles.mediaRefreshBtn}`
                }
                aria-label="Bild nacharbeiten"
                aria-pressed={mediaRefreshOn}
                onClick={() => {
                  setMenuOpen(false);
                  if (searchOpen) closeSearch();
                  requestBookMediaRefresh(speciesId);
                }}
              >
                <MediaRefreshGlyph />
              </button>
            ) : null}
            <button
              type="button"
              className={styles.iconBtn}
              aria-label="Suche öffnen"
              aria-expanded={searchOpen}
              onClick={() => {
                setMenuOpen(false);
                setSearchOpen(true);
              }}
            >
              <SearchGlyph />
            </button>
            <BookThemeToggle />
            <button
              type="button"
              className={styles.iconBtn}
              aria-label="Menü öffnen"
              aria-expanded={menuOpen}
              onClick={() => {
                if (searchOpen) closeSearch();
                setMenuOpen((open) => !open);
              }}
            >
              <MenuGlyph />
            </button>
          </div>
        </div>
      </div>

      {searchOpen
        ? createPortal(
            <div className={styles.searchOverlay} role="dialog" aria-modal="true" aria-label="Suche">
              <div className={styles.searchOverlayBar}>
                <Suspense fallback={null}>
                  <HeaderSearchGate overlay autoFocus onPicked={closeSearch} />
                </Suspense>
                <button
                  type="button"
                  className={styles.overlayClose}
                  onClick={closeSearch}
                >
                  Schließen
                </button>
              </div>
            </div>,
            document.body,
          )
        : null}

      {menuOpen ? (
        <BookNavMenu onClose={() => setMenuOpen(false)} />
      ) : null}
    </header>
  );
}
