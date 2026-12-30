"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { DK_BOOK_SPEC, type CultivarGridSize } from "@/config/dk-book-spec";
import { bookCopy } from "@/lib/book-copy";
import { parseBookLanguage, pickVernacularName } from "@/lib/book-sort";
import {
  cultivarPageCount,
  cultivarPageSlice,
  cultivarsForSpecies,
} from "@/lib/dk-cultivars";
import {
  fruitMediaDisplayUrl,
  fruitPlateCredit,
  pickFruitPlate,
} from "@/lib/fruit-media";
import { musterTitle } from "@/lib/muster-pages";
import type { BookLeafMeta } from "@/lib/catalog/types";
import type { SpeciesSteckbrief } from "@/lib/species";
import { BookLeafActions } from "./BookLeafActions";
import { DistributionMiniMap } from "./DistributionMiniMap";
import { PhotoPlaceholder } from "./PhotoPlaceholder";
import { SpeciesNotes } from "./SpeciesNotes";
import styles from "./DkBookLeaf.module.css";

type DkBookLeafProps = {
  data: SpeciesSteckbrief;
  meta: BookLeafMeta;
  sheet?: number;
  interactive?: boolean;
  language?: string;
  onPageCount?: (count: number) => void;
};

const CONTENT_SECTIONS = [
  "hero",
  "taste",
  "culinary",
  "cultivation",
  "legend",
] as const;

type ContentSection = (typeof CONTENT_SECTIONS)[number];

function filled(value: string | null | undefined): string | null {
  const text = value?.trim();
  return text ? text : null;
}

function firstSentence(value: string | null, pattern: RegExp): string | null {
  if (!value) return null;
  return value.split(/(?<=[.!?。])\s+/).find((part) => pattern.test(part)) ?? null;
}

function usdaLabel(zones: number[], unknownLabel: string): string {
  if (!zones.length) return unknownLabel;
  const min = Math.min(...zones);
  const max = Math.max(...zones);
  return min === max ? `USDA ${min}` : `USDA ${min}–${max}`;
}

function growthText(forms: string[], copy: ReturnType<typeof bookCopy>): string {
  if (!forms.length) return copy.growthFruit;
  return forms.map((form) => copy.growthLabels[form] ?? form).join(", ");
}

function useText(uses: string[], copy: ReturnType<typeof bookCopy>): string {
  if (!uses.length) return copy.useFood;
  return uses.map((use) => copy.useLabels[use] ?? use.replaceAll("_", " ")).join(", ");
}

function HabitGlyph() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
      <path
        d="M12 20V9M12 9c-3.2 0-5.4-2.2-5.4-4.6C9.4 4.4 12 6.2 12 9Zm0 0c3.2 0 5.4-2.2 5.4-4.6C14.6 4.4 12 6.2 12 9Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
    </svg>
  );
}

function UseGlyph() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
      <path d="M7 4.4v6.2c0 1.4.8 2.4 2 2.8V20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      <path d="M7 4.4v4.4M9.2 4.4v4.4" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      <path d="M16.6 4.4c0 4.8-2 6.2-2 8.4V20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
}

function packSections(
  heights: number[],
  available: number,
): ContentSection[][] {
  const pages: ContentSection[][] = [[]];
  let used = 0;
  CONTENT_SECTIONS.forEach((section, index) => {
    const height = heights[index] ?? 0;
    const current = pages[pages.length - 1];
    if (current.length > 0 && used + height > available) {
      pages.push([section]);
      used = height;
      return;
    }
    current.push(section);
    used += height;
  });
  return pages;
}

export function DkBookLeaf({
  data,
  meta,
  sheet = 0,
  interactive = true,
  language = "de",
  onPageCount,
}: DkBookLeafProps) {
  const copy = bookCopy(language);
  const { species, family, genus, profile, vernacular_names, regions, media } = data;
  const locale = parseBookLanguage(language);
  const vernacular =
    pickVernacularName(
      vernacular_names.filter((item) => {
        const code = (item.language_code ?? "").trim().toLowerCase();
        return !code || code === locale || code.startsWith(`${locale}-`);
      }),
      locale,
    ) || species.scientific_name;
  const title = musterTitle(species.id, locale, vernacular);
  const cultivars = cultivarsForSpecies(species.id);
  const [gridSize, setGridSize] = useState<CultivarGridSize>(
    DK_BOOK_SPEC.cultivarGallery.defaultGridSize,
  );
  const plate = pickFruitPlate(media);
  const preview = fruitMediaDisplayUrl(plate?.url, "medium") ?? plate?.url ?? "";
  const [src, setSrc] = useState(preview);
  const [failed, setFailed] = useState(false);
  const [pages, setPages] = useState<ContentSection[][]>([
    [...CONTENT_SECTIONS],
  ]);
  const [needsMeasure, setNeedsMeasure] = useState(true);
  const sheetRef = useRef<HTMLElement | null>(null);
  const bodyRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setSrc(preview);
    setFailed(false);
  }, [preview, plate?.url]);

  useEffect(() => {
    setPages([[...CONTENT_SECTIONS]]);
    setNeedsMeasure(true);
  }, [species.id, language]);

  useEffect(() => {
    const onResize = () => {
      setPages([[...CONTENT_SECTIONS]]);
      setNeedsMeasure(true);
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const flavor = filled(profile.flavor_notes);
  const hook =
    filled(profile.unique_feature) ??
    (flavor ? flavor.split(/(?<=[.!?。])\s+/)[0] ?? flavor : null);
  const bestUse = filled(profile.best_use);
  const prep = filled(profile.prep_tip);
  const pairings = filled(profile.pairings_notes);
  const care = filled(profile.care_notes);
  const season = filled(profile.fruiting_season);
  const where = filled(profile.where_to_find) ?? filled(profile.distribution);
  const safetyPattern =
    /nicht essbar|nicht verzehren|giftig|toxisch|do not eat|inedible/i;
  const safety = firstSentence(flavor, safetyPattern)
    ?? firstSentence(bestUse, safetyPattern)
    ?? firstSentence(prep, safetyPattern);

  const cultivarPages = cultivarPageCount(cultivars, gridSize);
  const contentPageCount = pages?.length ?? 1;
  const totalPages = contentPageCount + cultivarPages;
  const page = Math.min(Math.max(sheet, 0), Math.max(totalPages - 1, 0));
  const cultivarIndex = page - contentPageCount;
  const showingCultivars = cultivarIndex >= 0;
  const visibleSections = showingCultivars
    ? []
    : pages?.[page] ?? [...CONTENT_SECTIONS];
  const measuring = needsMeasure;

  useLayoutEffect(() => {
    if (!measuring) return;
    const sheetEl = sheetRef.current;
    const bodyEl = bodyRef.current;
    if (!sheetEl || !bodyEl) {
      const retry = window.requestAnimationFrame(() => setNeedsMeasure(true));
      return () => window.cancelAnimationFrame(retry);
    }
    const mobile = window.innerWidth < 768;
    if (mobile || DK_BOOK_SPEC.pageMode !== "single-default-dynamic-overflow") {
      setPages([[...CONTENT_SECTIONS]]);
      setNeedsMeasure(false);
      return;
    }
    const available = Math.max(bodyEl.clientHeight, 1);
    const heights = CONTENT_SECTIONS.map((section) => {
      const node = bodyEl.querySelector(`[data-dk-section="${section}"]`);
      return node instanceof HTMLElement ? node.offsetHeight + 12 : 0;
    });
    const packed = packSections(heights, available);
    const totalHeight = heights.reduce((sum, value) => sum + value, 0);
    setPages(totalHeight <= available + 8 ? [[...CONTENT_SECTIONS]] : packed);
    setNeedsMeasure(false);
    const pendingImages = [...sheetEl.querySelectorAll("img")].filter(
      (img) => !img.complete,
    );
    pendingImages.forEach((img) => {
      img.addEventListener(
        "load",
        () => {
          setPages([[...CONTENT_SECTIONS]]);
          setNeedsMeasure(true);
        },
        { once: true },
      );
    });
  }, [measuring, species.id, language]);

  useEffect(() => {
    onPageCount?.(totalPages);
  }, [onPageCount, totalPages]);

  const cultivarItems = useMemo(
    () =>
      showingCultivars
        ? cultivarPageSlice(cultivars, cultivarIndex, gridSize)
        : [],
    [showingCultivars, cultivars, cultivarIndex, gridSize],
  );

  function show(section: ContentSection): boolean {
    return measuring || visibleSections.includes(section);
  }

  return (
    <div className={styles.leaf}>
      <div className={styles.topRule}>
        <span>Fruitimap</span>
        <span>
          {copy.page} {meta.pageNumber} · {page + 1}/{totalPages}
        </span>
      </div>
      <header className={styles.head}>
        <h1 className={styles.title}>{title}</h1>
        <p className={styles.latin}>{species.scientific_name}</p>
      </header>
    <article
      ref={sheetRef}
      className={measuring ? `${styles.sheet} ${styles.measure}` : styles.sheet}
      data-dk-sheet={page + 1}
    >
      <div className={styles.body} ref={bodyRef}>
        {showingCultivars ? (
          <>
            <div className={styles.gridBar}>
              <p className={styles.sectionTitle}>
                {locale === "de" ? "Sorten" : "Cultivars"}
              </p>
              {DK_BOOK_SPEC.cultivarGallery.gridSizes.map((size) => (
                <button
                  key={size}
                  type="button"
                  className={
                    gridSize === size
                      ? `${styles.gridBtn} ${styles.gridBtnOn}`
                      : styles.gridBtn
                  }
                  aria-pressed={gridSize === size}
                  onClick={() => setGridSize(size)}
                >
                  {size}
                </button>
              ))}
            </div>
            <div className={gridSize === 9 ? styles.grid9 : styles.grid6}>
              {cultivarItems.map((item) => (
                <figure key={item.id} className={styles.tile}>
                  <div className={styles.tileArt}>
                    {item.imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={item.imageUrl} alt={item.name} />
                    ) : (
                      locale === "de" ? "Bild folgt" : "Image pending"
                    )}
                  </div>
                  <figcaption className={styles.tileName}>{item.name}</figcaption>
                </figure>
              ))}
            </div>
          </>
        ) : (
          <>
            {show("hero") ? (
              <section data-dk-section="hero">
                <div className={styles.hero}>
                  <figure className={styles.photo}>
                    {plate && !failed ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={src || plate.url}
                        alt={plate.alt_text || plate.caption || species.scientific_name}
                        onError={() => {
                          if (plate.url && src !== plate.url) {
                            setSrc(plate.url);
                            return;
                          }
                          setFailed(true);
                        }}
                      />
                    ) : (
                      <div className={styles.photoFallback}>
                        <PhotoPlaceholder
                          scientificName={species.scientific_name}
                          family={family.scientific_name}
                          genus={genus.scientific_name}
                        />
                      </div>
                    )}
                    {plate && fruitPlateCredit(plate) ? (
                      <figcaption className={styles.caption}>
                        {fruitPlateCredit(plate)}
                      </figcaption>
                    ) : null}
                  </figure>
                  <div className={styles.icons}>
                    <p className={styles.iconRow}>
                      <span className={styles.iconMark}>
                        <HabitGlyph />
                      </span>
                      <span>
                        <span className={styles.iconLabel}>{copy.legendGrowth}</span>
                        <span className={styles.iconValue}>
                          {growthText(profile.growth_forms, copy)}
                        </span>
                      </span>
                    </p>
                    <p className={styles.iconRow}>
                      <span className={styles.usda}>
                        {usdaLabel(profile.usda_hardiness_zones, copy.usdaUnknown)}
                      </span>
                      <span>
                        <span className={styles.iconLabel}>{copy.legendUsda}</span>
                        {profile.usda_hardiness_zones.length ? (
                          <span className={styles.iconValue}>
                            {copy.zone} {profile.usda_hardiness_zones.join(", ")}
                          </span>
                        ) : null}
                      </span>
                    </p>
                    <p className={styles.iconRow}>
                      <span className={styles.iconMark}>
                        <UseGlyph />
                      </span>
                      <span>
                        <span className={styles.iconLabel}>{copy.legendUse}</span>
                        <span className={styles.iconValue}>
                          {useText(profile.uses, copy)}
                        </span>
                      </span>
                    </p>
                  </div>
                </div>
                {hook || flavor ? (
                  <p className={styles.hook}>{hook ?? flavor}</p>
                ) : null}
              </section>
            ) : null}

            {show("taste") ? (
              <section className={styles.section} data-dk-section="taste">
                <h2 className={styles.sectionTitle}>{copy.tasteAroma}</h2>
                {flavor ? <p className={styles.prose}>{flavor}</p> : null}
                {bestUse ? (
                  <p className={styles.fact}>
                    <strong>{copy.bestUse}. </strong>
                    {bestUse}
                  </p>
                ) : null}
              </section>
            ) : null}

            {show("culinary") ? (
              <section className={styles.section} data-dk-section="culinary">
                <h2 className={styles.sectionTitle}>{copy.useKitchen}</h2>
                {profile.uses.length ? (
                  <p className={styles.fact}>
                    <strong>{copy.kitchen}. </strong>
                    {useText(profile.uses, copy)}
                  </p>
                ) : null}
                {profile.used_parts.length ? (
                  <p className={styles.fact}>
                    <strong>{copy.usedParts}. </strong>
                    {profile.used_parts
                      .map((part) => copy.partLabels[part] ?? part)
                      .join(", ")}
                  </p>
                ) : null}
                {prep ? <p className={styles.prose}>{prep}</p> : null}
                {pairings ? (
                  <p className={styles.fact}>
                    <strong>{copy.pairings}. </strong>
                    {pairings}
                  </p>
                ) : null}
                {safety ? <p className={styles.safety}>{safety}</p> : null}
              </section>
            ) : null}

            {show("cultivation") ? (
              <section className={styles.section} data-dk-section="cultivation">
                <h2 className={styles.sectionTitle}>{copy.holdingGarden}</h2>
                <p className={styles.fact}>
                  <strong>{copy.growthForm}. </strong>
                  {growthText(profile.growth_forms, copy)}
                </p>
                {season ? (
                  <p className={styles.fact}>
                    <strong>{copy.fruitingSeason}. </strong>
                    {season}
                  </p>
                ) : null}
                {care ? <p className={styles.prose}>{care}</p> : null}
                <h2 className={styles.sectionTitle}>{copy.distribution}</h2>
                <div className={styles.mapWrap}>
                  <DistributionMiniMap
                    regions={regions}
                    distribution={filled(profile.distribution)}
                    language={language}
                  />
                </div>
                {where ? <p className={styles.prose}>{where}</p> : null}
              </section>
            ) : null}

            {show("legend") ? (
              <section data-dk-section="legend">
                <div className={styles.legend}>
                  <span>{copy.legendGrowth}</span>
                  <span className={styles.usda}>
                    {usdaLabel(profile.usda_hardiness_zones, copy.usdaUnknown)}
                  </span>
                  <span>{copy.legendUse}</span>
                </div>
              </section>
            ) : null}
          </>
        )}
      </div>

      <div className={styles.bottomRule}>
        <span>{family.scientific_name}</span>
        <span>
          {page + 1} / {totalPages}
        </span>
      </div>
    </article>
      {interactive ? (
        <details className={styles.curator}>
          <summary>{copy.notesActions}</summary>
          <div className={styles.curatorBody}>
            <SpeciesNotes
              speciesId={species.id}
              scientificName={species.scientific_name}
              language={language}
              embedded
            />
            <BookLeafActions
              speciesId={species.id}
              scientificName={species.scientific_name}
              language={language}
            />
          </div>
        </details>
      ) : null}
    </div>
  );
}
