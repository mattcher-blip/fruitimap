"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  Suspense,
  useEffect,
  useState,
  useTransition,
} from "react";
import { BookFilterButton } from "./BookFilterButton";
import { BookThemeToggle } from "./BookThemeToggle";
import { LanguageSwitcherGate } from "./LanguageSwitcherGate";
import { VernacularSuggestField } from "./VernacularSuggestField";
import { useCatalogSessionOptional } from "./CatalogSession";
import { catalogViewHref } from "@/lib/catalog-view";
import { useAppLocale } from "@/lib/use-app-locale";
import styles from "./AppNav.module.css";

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

function HeaderSearch() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const language = useAppLocale();
  const session = useCatalogSessionOptional();
  const [pending, startTransition] = useTransition();
  const urlQ = searchParams.get("q") ?? "";
  const [value, setValue] = useState(urlQ);

  useEffect(() => {
    setValue(urlQ);
  }, [urlQ]);

  function pushQuery(next: string) {
    const trimmed = next.trim();
    startTransition(() => {
      session?.setStream((prev) => ({
        ...prev,
        search: { ...prev.search, query: trimmed, speciesIds: undefined },
      }));
      if (pathname === "/karte" || pathname.startsWith("/karte/")) {
        const params = new URLSearchParams(searchParams.toString());
        if (trimmed) params.set("q", trimmed);
        else params.delete("q");
        const qs = params.toString();
        router.replace(qs ? `/karte?${qs}` : "/karte", { scroll: false });
        return;
      }
      if (pathname === "/galerie" || pathname.startsWith("/galerie/")) {
        const params = new URLSearchParams(searchParams.toString());
        if (trimmed) params.set("q", trimmed);
        else params.delete("q");
        const qs = params.toString();
        router.replace(qs ? `/galerie?${qs}` : "/galerie", { scroll: false });
      }
    });
  }

  return (
    <div className={styles.search}>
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
        onSelect={(hit) => {
          setValue(hit.scientific_name);
          session?.setActiveSpeciesId(hit.species_id);
          startTransition(() => {
            router.push(
              catalogViewHref(session?.view ?? "book", hit.species_id, language),
            );
          });
        }}
      />
      {pending ? <span className={styles.srOnly}>Suche läuft</span> : null}
    </div>
  );
}

function HeaderSearchGate() {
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
      <HeaderSearch />
    </Suspense>
  );
}

export function AppNav() {
  return (
    <header className={styles.header}>
      <div className={styles.inner}>
        <div className={styles.brandRow}>
          <Link href="/frucht-buch" className={styles.brand}>
            <FruitSignet className={styles.brandIcon} />
            <span className={styles.brandText}>Fruitimap</span>
          </Link>
          <Suspense fallback={null}>
            <HeaderSearchGate />
          </Suspense>
          <Link href="/scanner" className={styles.scanLink}>
            Scan
          </Link>
          <LanguageSwitcherGate />
          <BookThemeToggle />
          <Suspense fallback={null}>
            <BookFilterButton />
          </Suspense>
        </div>
      </div>
    </header>
  );
}
