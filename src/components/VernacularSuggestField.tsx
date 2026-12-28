"use client";

import { useEffect, useId, useRef, useState } from "react";
import { fetchVernacularSuggest } from "@/lib/catalog/client";
import type { VernacularSuggestHit } from "@/lib/catalog/types";
import { DEFAULT_BOOK_LANGUAGE } from "@/lib/book-sort";
import { canonicalLanguageCode } from "@/lib/vernacular-search";
import styles from "./vernacular-suggest.module.css";

type VernacularSuggestFieldProps = {
  value: string;
  onChange: (next: string) => void;
  onSelect?: (hit: VernacularSuggestHit) => void;
  language?: string;
  allLanguages?: boolean;
  placeholder?: string;
  ariaLabel?: string;
  className?: string;
  inputClassName?: string;
  tone?: "light" | "header";
};

function languageBadge(code: string): string {
  const canonical = canonicalLanguageCode(code);
  return (canonical || "?").toUpperCase();
}

function hashHue(seed: string): number {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 33 + seed.charCodeAt(i)) >>> 0;
  }
  return hash % 360;
}

function SuggestThumbFallback({
  family,
  genus,
}: {
  family?: string | null;
  genus: string;
}) {
  const hue = hashHue(family || genus || "fruit");
  return (
    <span
      className={styles.thumbFallback}
      style={{
        ["--thumb-plate" as string]: `hsl(${hue} 38% 90%)`,
        ["--thumb-fruit" as string]: `hsl(${hue} 48% 78%)`,
        ["--thumb-stroke" as string]: `hsl(${hue} 42% 36%)`,
        ["--thumb-leaf" as string]: `hsl(${(hue + 78) % 360} 28% 42%)`,
      }}
      aria-hidden
    >
      <svg viewBox="0 0 160 160" className={styles.thumbArt}>
        <path
          className={styles.thumbFruit}
          d="M80 28c18 22 34 34 34 58 0 22-15 38-34 38S46 108 46 86c0-24 16-36 34-58Z"
        />
        <path className={styles.thumbVein} d="M80 42c0 28 0 52 0 78" />
        <path
          className={styles.thumbLeaf}
          d="M80 28c8-10 18-14 28-12-8 8-12 16-12 24"
        />
      </svg>
    </span>
  );
}

export function VernacularSuggestField({
  value,
  onChange,
  onSelect,
  language = DEFAULT_BOOK_LANGUAGE,
  allLanguages = true,
  placeholder = "Art, Trivialname, Synonym …",
  ariaLabel = "Schnellsuche",
  className,
  inputClassName,
  tone = "light",
}: VernacularSuggestFieldProps) {
  const listId = useId();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [items, setItems] = useState<VernacularSuggestHit[]>([]);
  const [pending, setPending] = useState(false);
  const requestRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const q = value.trim();
    abortRef.current?.abort();
    if (q.length < 2) {
      setItems([]);
      setOpen(false);
      setPending(false);
      return;
    }
    const requestId = ++requestRef.current;
    const controller = new AbortController();
    abortRef.current = controller;
    const timer = window.setTimeout(() => {
      setPending(true);
      void fetchVernacularSuggest({
        q,
        limit: 12,
        language,
        allLanguages,
        signal: controller.signal,
      })
        .then((result) => {
          if (requestId !== requestRef.current) return;
          setItems(result.items);
          setActiveIndex(0);
          setOpen(result.items.length > 0);
        })
        .catch((err: unknown) => {
          if (controller.signal.aborted || requestId !== requestRef.current) return;
          if (err instanceof DOMException && err.name === "AbortError") return;
          setItems([]);
          setOpen(false);
        })
        .finally(() => {
          if (requestId === requestRef.current) setPending(false);
        });
    }, 280);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [value, language, allLanguages]);

  useEffect(() => {
    function onPointerDown(event: MouseEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    window.addEventListener("mousedown", onPointerDown);
    return () => window.removeEventListener("mousedown", onPointerDown);
  }, []);

  function choose(hit: VernacularSuggestHit) {
    onSelect?.(hit);
    onChange(hit.scientific_name);
    setOpen(false);
  }

  return (
    <div
      ref={rootRef}
      className={[
        styles.root,
        tone === "header" ? styles.rootHeader : "",
        className ?? "",
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <input
        className={inputClassName ?? styles.input}
        type="search"
        value={value}
        aria-label={ariaLabel}
        aria-autocomplete="list"
        aria-controls={listId}
        aria-expanded={open}
        role="combobox"
        placeholder={placeholder}
        autoComplete="off"
        onChange={(event) => {
          onChange(event.target.value);
          setOpen(true);
        }}
        onFocus={() => {
          if (items.length > 0) setOpen(true);
        }}
        onKeyDown={(event) => {
          if (!open || items.length === 0) return;
          if (event.key === "ArrowDown") {
            event.preventDefault();
            setActiveIndex((index) => (index + 1) % items.length);
          } else if (event.key === "ArrowUp") {
            event.preventDefault();
            setActiveIndex((index) => (index - 1 + items.length) % items.length);
          } else if (event.key === "Enter") {
            event.preventDefault();
            const hit = items[activeIndex];
            if (hit) choose(hit);
          } else if (event.key === "Escape") {
            setOpen(false);
          }
        }}
      />
      {open && items.length > 0 && (
        <ul
          id={listId}
          className={styles.list}
          role="listbox"
          aria-label="Trivialnamen-Treffer"
        >
          {items.map((hit, index) => (
            <li key={`${hit.species_id}:${hit.language_code}:${hit.matched_vernacular_name}`}>
              <button
                type="button"
                role="option"
                aria-selected={index === activeIndex}
                className={
                  index === activeIndex
                    ? `${styles.option} ${styles.optionActive}`
                    : styles.option
                }
                onMouseEnter={() => setActiveIndex(index)}
                onClick={() => choose(hit)}
              >
                {hit.photoUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    className={styles.thumb}
                    src={hit.photoUrl}
                    alt=""
                    loading="lazy"
                    decoding="async"
                  />
                ) : (
                  <SuggestThumbFallback family={hit.family} genus={hit.genus} />
                )}
                <span className={styles.meta}>
                  <span className={styles.vernacularRow}>
                    <span className={styles.vernacular}>
                      {hit.matched_vernacular_name}
                    </span>
                    {(hit.kind === "genus" || hit.language_code) && (
                      <span className={styles.langBadge}>
                        {hit.kind === "genus"
                          ? "Gattung"
                          : `${languageBadge(hit.language_code)}${hit.is_preferred ? " · pref" : ""}`}
                      </span>
                    )}
                  </span>
                  <span className={styles.scientific}>
                    {hit.kind === "genus" ? `${hit.genus} · Gattung` : hit.scientific_name}
                  </span>
                  <span className={styles.genus}>{hit.kind === "genus" ? "" : hit.genus}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {pending && open && items.length === 0 && value.trim().length >= 2 && (
        <p className={styles.status} role="status">
          Suche …
        </p>
      )}
    </div>
  );
}
