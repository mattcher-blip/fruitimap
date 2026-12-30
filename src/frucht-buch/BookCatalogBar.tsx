"use client";

import { useState } from "react";
import {
  TASTE_OPTIONS,
  USDA_ZONE_OPTIONS,
  type FilterValue,
  type SearchState,
} from "@/lib/filters";
import { bookCopy, formatBookCount } from "@/lib/book-copy";
import type { TraitCoverage, VernacularSuggestHit } from "@/lib/catalog/types";
import { hasSparseTraitFilter } from "@/lib/data-tiers";
import type { BookBookmark } from "./book-storage";
import { resolveBookPaint } from "@/lib/book-colors";
import { DEFAULT_BOOK_SORT, type BookSortMode } from "@/lib/book-sort";
import { VernacularSuggestField } from "@/components/VernacularSuggestField";
import styles from "./book-catalog-bar.module.css";

const COLOR_CHIPS = [
  "rot",
  "orange",
  "gelb",
  "grün",
  "blau",
  "violett",
  "braun",
  "weiß",
  "schwarz",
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
  sort = DEFAULT_BOOK_SORT,
  language = "de",
}: BookCatalogBarProps) {
  const copy = bookCopy(language);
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

  function colorLabel(value: FilterValue | undefined): string {
    if (typeof value !== "string" || !value) return copy.color;
    const label = copy.colorChips[value] ?? value;
    return `${copy.color} · ${label}`;
  }

  function tasteLabel(value: FilterValue | undefined): string {
    if (!Array.isArray(value) || value.length === 0) return copy.taste;
    const labels = value
      .map((v) => copy.tasteLabels[v] ?? TASTE_OPTIONS.find((o) => o.value === v)?.label ?? v)
      .join(", ");
    return `${copy.taste} · ${labels}`;
  }

  function usdaLabel(value: FilterValue | undefined): string {
    if (!Array.isArray(value) || value.length === 0) return "USDA";
    return `USDA · ${value.join(", ")}`;
  }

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
      aria-label={copy.searchAndFilter}
      style={chipPaint}
    >
      <div className={styles.row}>
        <div className={styles.searchWrap}>
          <span className={styles.srOnly}>{copy.quickSearch}</span>
          <VernacularSuggestField
            value={search.query}
            language={language}
            allLanguages
            inputClassName={styles.search}
            placeholder={copy.searchPlaceholder}
            onChange={(query) => patch({ query, speciesIds: undefined })}
            onSelect={(hit) => {
              if (onVernacularSelect) onVernacularSelect(hit);
              else {
                onSearchChange({
                  ...search,
                  query: hit.kind === "genus" ? hit.genus : hit.scientific_name,
                  speciesIds: hit.kind === "genus" ? undefined : [hit.species_id],
                  filters:
                    hit.kind === "genus"
                      ? { ...search.filters, genus: hit.genus }
                      : search.filters,
                });
              }
            }}
          />
        </div>
        <button type="button" className={styles.mapBtn} onClick={onShowOnMap}>
          {copy.showOnMap}
        </button>
      </div>

      <div className={styles.chips} role="toolbar" aria-label={copy.quickFilter}>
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
          {copy.photoOnly}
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
          {copy.photoOpen}
        </button>
        <button
          type="button"
          className={
            search.fruitLikely ? `${styles.chip} ${styles.chipActive}` : styles.chip
          }
          aria-pressed={Boolean(search.fruitLikely)}
          onClick={() =>
            patch({
              fruitLikely: !search.fruitLikely,
            })
          }
        >
          {copy.fruitLikely}
        </button>
        <button
          type="button"
          className={
            search.mediaRefreshOnly ? `${styles.chip} ${styles.chipActive}` : styles.chip
          }
          aria-pressed={Boolean(search.mediaRefreshOnly)}
          onClick={() =>
            patch({
              mediaRefreshOnly: !search.mediaRefreshOnly,
            })
          }
        >
          {copy.mediaRefreshOnly}
        </button>
        <button
          type="button"
          className={
            search.coreOnly ? `${styles.chip} ${styles.chipActive}` : styles.chip
          }
          aria-pressed={Boolean(search.coreOnly)}
          onClick={() =>
            patch({
              coreOnly: !search.coreOnly,
            })
          }
        >
          {copy.coreOnly}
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
            ? copy.showUnreviewed
            : copy.unreviewedVisible}
        </button>
        <button
          type="button"
          className={
            bookmarkOnly ? `${styles.chip} ${styles.chipActive}` : styles.chip
          }
          aria-pressed={bookmarkOnly}
          disabled={!bookmark}
          title={bookmark ? bookmark.scientificName : copy.noBookmarkYet}
          onClick={() => onBookmarkOnly(!bookmarkOnly)}
        >
          {copy.bookmark}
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
          {copy.wishlist}
        </button>
      </div>
      <button
        type="button"
        className={moreOpen ? `${styles.moreToggle} ${styles.chipActive}` : styles.moreToggle}
        aria-expanded={moreOpen}
        onClick={() => setMoreOpen((v) => !v)}
      >
        {copy.moreFilters}
      </button>

      {menu === "color" && (
        <div className={styles.menu} role="listbox" aria-label={copy.color}>
          {COLOR_CHIPS.map((value) => (
            <button
              key={value}
              type="button"
              role="option"
              aria-selected={color === value}
              className={
                color === value
                  ? `${styles.menuBtn} ${styles.menuBtnActive}`
                  : styles.menuBtn
              }
              onClick={() => {
                setFilter("color", color === value ? undefined : value);
                setMenu(null);
              }}
            >
              {copy.colorChips[value] ?? value}
            </button>
          ))}
        </div>
      )}

      {menu === "taste" && (
        <div className={styles.menu} role="listbox" aria-label={copy.taste}>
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
                {copy.tasteLabels[opt.value] ?? opt.label}
              </button>
            );
          })}
        </div>
      )}

      {menu === "usda" && (
        <div className={styles.menu} role="listbox" aria-label="USDA">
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
          {copy.color} {formatBookCount(coverage.withColor, language)}/{formatBookCount(coverage.total, language)}
          {" · "}
          {copy.photo} {formatBookCount(coverage.withPhoto, language)}/{formatBookCount(coverage.total, language)}
          {" · "}
          {copy.taste} {formatBookCount(coverage.withTaste, language)}/{formatBookCount(coverage.total, language)}
          {" · "}
          USDA {formatBookCount(coverage.withUsda, language)}/{formatBookCount(coverage.total, language)}
          {" · "}
          {copy.shelfLife} {formatBookCount(coverage.withShelfLife, language)}/{formatBookCount(coverage.total, language)}
          {" · "}
          Tier 1 {formatBookCount(coverage.tier1, language)}
          {hasSparseTraitFilter(search)
            ? search.traitMode === "strict"
              ? ` · ${copy.coverageStrict}`
              : ` · ${copy.coverageResilient}`
            : ` · ${copy.coverageMarked}`}
        </p>
      )}

      {moreOpen && (
        <div className={styles.more} aria-label={copy.moreFilters}>
          <label className={styles.field}>
            <span>{copy.family}</span>
            <input
              value={family}
              onChange={(e) => setFilter("family", e.target.value)}
              placeholder={copy.familyPlaceholder}
            />
          </label>
          <label className={styles.field}>
            <span>{copy.genus}</span>
            <input
              value={genus}
              onChange={(e) => setFilter("genus", e.target.value)}
              placeholder={copy.genusPlaceholder}
            />
          </label>
          <label className={styles.field}>
            <span>{copy.countries}</span>
            <input
              value={countries}
              onChange={(e) => setFilter("countries", e.target.value)}
              placeholder={copy.countryRegion}
            />
          </label>
        </div>
      )}
    </section>
  );
}
