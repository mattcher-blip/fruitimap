"use client";

import { useState } from "react";
import {
  TASTE_OPTIONS,
  USDA_ZONE_OPTIONS,
  type FilterValue,
  type SearchState,
} from "@/lib/filters";
import { formatCount } from "@/lib/catalog/scope";
import type { TraitCoverage, VernacularSuggestHit } from "@/lib/catalog/types";
import { hasSparseTraitFilter } from "@/lib/data-tiers";
import type { BookBookmark } from "./book-storage";
import { resolveBookPaint } from "@/lib/book-colors";
import type { BookSortMode } from "@/lib/book-sort";
import { VernacularSuggestField } from "@/components/VernacularSuggestField";
import styles from "./book-catalog-bar.module.css";

const COLOR_CHIPS = [
  { value: "rot", label: "Rot" },
  { value: "orange", label: "Orange" },
  { value: "gelb", label: "Gelb" },
  { value: "grün", label: "Grün" },
  { value: "blau", label: "Blau" },
  { value: "violett", label: "Violett" },
  { value: "braun", label: "Braun" },
  { value: "weiß", label: "Weiß" },
  { value: "schwarz", label: "Schwarz" },
] as const;

type ChipMenu = "color" | "taste" | "usda" | null;

type BookCatalogBarProps = {
  search: SearchState;
  onSearchChange: (next: SearchState) => void;
  onVernacularSelect?: (hit: VernacularSuggestHit) => void;
  bookmark: BookBookmark | null;
  wishlistIds: string[];
  bookmarkOnly: boolean;
  wishlistOnly: boolean;
  onBookmarkOnly: (next: boolean) => void;
  onWishlistOnly: (next: boolean) => void;
  onShowOnMap: () => void;
  coverage?: TraitCoverage | null;
  tone?: "light" | "book";
  sort?: BookSortMode;
  language?: string;
};

function colorLabel(value: FilterValue | undefined): string {
  if (typeof value !== "string" || !value) return "Farbe";
  const hit = COLOR_CHIPS.find((c) => c.value === value);
  return hit ? `Farbe · ${hit.label}` : `Farbe · ${value}`;
}

function tasteLabel(value: FilterValue | undefined): string {
  if (!Array.isArray(value) || value.length === 0) return "Geschmack";
  const labels = value
    .map((v) => TASTE_OPTIONS.find((o) => o.value === v)?.label ?? v)
    .join(", ");
  return `Geschmack · ${labels}`;
}

function usdaLabel(value: FilterValue | undefined): string {
  if (!Array.isArray(value) || value.length === 0) return "USDA";
  return `USDA · ${value.join(", ")}`;
}

export function BookCatalogBar({
  search,
  onSearchChange,
  onVernacularSelect,
  bookmark,
  wishlistIds,
  bookmarkOnly,
  wishlistOnly,
  onBookmarkOnly,
  onWishlistOnly,
  onShowOnMap,
  coverage,
  tone = "light",
  sort = "curated",
  language = "de",
}: BookCatalogBarProps) {
  const [menu, setMenu] = useState<ChipMenu>(null);
  const [moreOpen, setMoreOpen] = useState(false);

  const color = typeof search.filters.color === "string" ? search.filters.color : "";
  const tastes = Array.isArray(search.filters.taste) ? search.filters.taste : [];
  const zones = Array.isArray(search.filters.usda_zones)
    ? search.filters.usda_zones
    : [];
  const family =
    typeof search.filters.family === "string" ? search.filters.family : "";
  const genus = typeof search.filters.genus === "string" ? search.filters.genus : "";
  const countries =
    typeof search.filters.countries === "string" ? search.filters.countries : "";

  function patch(partial: Partial<SearchState>) {
    onSearchChange({ ...search, ...partial });
  }

  const paint = resolveBookPaint({
    sort,
    filters: search.filters,
    familyName: family,
    usdaZones: zones.map(Number),
    tastes,
  });
  const chipPaint = {
    ["--chip-fill" as string]: paint.fill,
    ["--chip-ink" as string]: paint.chipInk,
    ["--chip-ink-dark" as string]: paint.chipInkDark,
    ["--chip-border" as string]: paint.border,
    ["--chip-border-dark" as string]: paint.borderDark,
  };

  function setFilter(key: "color" | "taste" | "usda_zones" | "family" | "genus" | "countries", value: FilterValue | undefined) {
    const filters = { ...search.filters };
    if (
      value == null ||
      value === "" ||
      (Array.isArray(value) && value.length === 0)
    ) {
      delete filters[key];
    } else {
      filters[key] = value;
    }
    onSearchChange({ ...search, filters });
  }

  return (
    <section
      className={tone === "book" ? `${styles.bar} ${styles.barBook}` : styles.bar}
      aria-label="Suche und Filter"
      style={chipPaint}
    >
      <div className={styles.row}>
        <div className={styles.searchWrap}>
          <span className={styles.srOnly}>Schnellsuche</span>
          <VernacularSuggestField
            value={search.query}
            language={language}
            allLanguages
            inputClassName={styles.search}
            placeholder="Art, Trivialname, Synonym …"
            onChange={(query) => patch({ query, speciesIds: undefined })}
            onSelect={(hit) => {
              if (onVernacularSelect) onVernacularSelect(hit);
              else {
                onSearchChange({
                  ...search,
                  query: hit.scientific_name,
                  speciesIds: [hit.species_id],
                });
              }
            }}
          />
        </div>
        <button type="button" className={styles.mapBtn} onClick={onShowOnMap}>
          Auf Karte zeigen
        </button>
      </div>

      <div className={styles.chips} role="toolbar" aria-label="Schnellfilter">
        <button
          type="button"
          className={color ? `${styles.chip} ${styles.chipActive}` : styles.chip}
          aria-expanded={menu === "color"}
          onClick={() => setMenu((m) => (m === "color" ? null : "color"))}
        >
          {colorLabel(search.filters.color)}
        </button>
        <button
          type="button"
          className={
            tastes.length ? `${styles.chip} ${styles.chipActive}` : styles.chip
          }
          aria-expanded={menu === "taste"}
          onClick={() => setMenu((m) => (m === "taste" ? null : "taste"))}
        >
          {tasteLabel(search.filters.taste)}
        </button>
        <button
          type="button"
          className={
            zones.length ? `${styles.chip} ${styles.chipActive}` : styles.chip
          }
          aria-expanded={menu === "usda"}
          onClick={() => setMenu((m) => (m === "usda" ? null : "usda"))}
        >
          {usdaLabel(search.filters.usda_zones)}
        </button>
        <button
          type="button"
          className={
            search.photoOnly ? `${styles.chip} ${styles.chipActive}` : styles.chip
          }
          aria-pressed={Boolean(search.photoOnly)}
          onClick={() =>
            patch({
              photoOnly: !search.photoOnly,
              photoOpen: false,
            })
          }
        >
          Nur mit Foto
        </button>
        <button
          type="button"
          className={
            search.photoOpen ? `${styles.chip} ${styles.chipActive}` : styles.chip
          }
          aria-pressed={Boolean(search.photoOpen)}
          onClick={() =>
            patch({
              photoOpen: !search.photoOpen,
              photoOnly: false,
            })
          }
        >
          Foto offen
        </button>
        <button
          type="button"
          className={
            search.traitMode !== "strict"
              ? `${styles.chip} ${styles.chipActive}`
              : styles.chip
          }
          aria-pressed={search.traitMode !== "strict"}
          onClick={() =>
            patch({
              traitMode: search.traitMode === "strict" ? "resilient" : "strict",
            })
          }
        >
          {search.traitMode === "strict"
            ? "Ungeprüfte Merkmale zeigen"
            : "Ungeprüfte Merkmale sichtbar"}
        </button>
        <button
          type="button"
          className={
            bookmarkOnly ? `${styles.chip} ${styles.chipActive}` : styles.chip
          }
          aria-pressed={bookmarkOnly}
          disabled={!bookmark}
          title={bookmark ? bookmark.scientificName : "Noch kein Lesezeichen"}
          onClick={() => onBookmarkOnly(!bookmarkOnly)}
        >
          Lesezeichen
        </button>
        <button
          type="button"
          className={
            wishlistOnly ? `${styles.chip} ${styles.chipActive}` : styles.chip
          }
          aria-pressed={wishlistOnly}
          disabled={wishlistIds.length === 0}
          onClick={() => onWishlistOnly(!wishlistOnly)}
        >
          Wunschliste
        </button>
      </div>
      <button
        type="button"
        className={moreOpen ? `${styles.moreToggle} ${styles.chipActive}` : styles.moreToggle}
        aria-expanded={moreOpen}
        onClick={() => setMoreOpen((v) => !v)}
      >
        Mehr Filter
      </button>

      {menu === "color" && (
        <div className={styles.menu} role="listbox" aria-label="Farbe">
          {COLOR_CHIPS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              role="option"
              aria-selected={color === opt.value}
              className={
                color === opt.value
                  ? `${styles.menuBtn} ${styles.menuBtnActive}`
                  : styles.menuBtn
              }
              onClick={() => {
                setFilter("color", color === opt.value ? undefined : opt.value);
                setMenu(null);
              }}
            >
              {opt.label}
            </button>
          ))}
        </div>
      )}

      {menu === "taste" && (
        <div className={styles.menu} role="listbox" aria-label="Geschmack">
          {TASTE_OPTIONS.map((opt) => {
            const on = tastes.includes(opt.value);
            return (
              <button
                key={opt.value}
                type="button"
                role="option"
                aria-selected={on}
                className={
                  on ? `${styles.menuBtn} ${styles.menuBtnActive}` : styles.menuBtn
                }
                onClick={() => {
                  const next = on
                    ? tastes.filter((t) => t !== opt.value)
                    : [...tastes, opt.value];
                  setFilter("taste", next);
                }}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      )}

      {menu === "usda" && (
        <div className={styles.menu} role="listbox" aria-label="USDA-Zone">
          {USDA_ZONE_OPTIONS.map((opt) => {
            const on = zones.includes(opt.value);
            return (
              <button
                key={opt.value}
                type="button"
                role="option"
                aria-selected={on}
                className={
                  on ? `${styles.menuBtn} ${styles.menuBtnActive}` : styles.menuBtn
                }
                onClick={() => {
                  const next = on
                    ? zones.filter((z) => z !== opt.value)
                    : [...zones, opt.value];
                  setFilter("usda_zones", next);
                }}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      )}

      {coverage && (
        <p className={styles.coverage} role="status">
          Farbe {formatCount(coverage.withColor)}/{formatCount(coverage.total)}
          {" · "}
          Foto {formatCount(coverage.withPhoto)}/{formatCount(coverage.total)}
          {" · "}
          Geschmack {formatCount(coverage.withTaste)}/{formatCount(coverage.total)}
          {" · "}
          USDA {formatCount(coverage.withUsda)}/{formatCount(coverage.total)}
          {" · "}
          Haltbarkeit {formatCount(coverage.withShelfLife)}/{formatCount(coverage.total)}
          {" · "}
          Tier 1 {formatCount(coverage.tier1)}
          {hasSparseTraitFilter(search)
            ? search.traitMode === "strict"
              ? " · Nur geprüfte Tags zählen als Treffer."
              : " · Fehlende Farb- und Foto-Einträge bleiben als Review sichtbar."
            : " · Einträge ohne Farbe oder Foto sind markiert."}
        </p>
      )}

      {moreOpen && (
        <div className={styles.more} aria-label="Mehr Filter">
          <label className={styles.field}>
            <span>Familie</span>
            <input
              value={family}
              onChange={(e) => setFilter("family", e.target.value)}
              placeholder="z. B. Rosaceae"
            />
          </label>
          <label className={styles.field}>
            <span>Gattung</span>
            <input
              value={genus}
              onChange={(e) => setFilter("genus", e.target.value)}
              placeholder="z. B. Malus"
            />
          </label>
          <label className={styles.field}>
            <span>Länder</span>
            <input
              value={countries}
              onChange={(e) => setFilter("countries", e.target.value)}
              placeholder="Land / Region"
            />
          </label>
        </div>
      )}
    </section>
  );
}
