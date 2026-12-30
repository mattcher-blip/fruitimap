"use client";

import { useEffect, useMemo, useState } from "react";
import {
  DK_BOOK_SPEC,
  type CultivarGridSize,
} from "@/config/dk-book-spec";
import { bookCopy } from "@/lib/book-copy";
import { parseBookLanguage } from "@/lib/book-sort";
import {
  cultivarPageCount,
  cultivarPageSlice,
  cultivarsForSpecies,
} from "@/lib/dk-cultivars";
import { pickEditorialFruitPlate } from "@/lib/editorial-media";
import {
  fruitMediaDisplayUrl,
  fruitPlateCredit,
} from "@/lib/fruit-media";
import {
  MANGO_CUT_PLATE,
  MANGO_HERO_PLATE,
  MANGO_SEED_PLATE,
  MANGO_TREE_PLATE,
  mangoCultivarImage,
} from "@/lib/mango-media";
import type { BookLeafMeta } from "@/lib/catalog/types";
import type { SpeciesMedia, SpeciesSteckbrief } from "@/lib/species";
import { BookLeafActions } from "./BookLeafActions";
import { DistributionMiniMap } from "./DistributionMiniMap";
import { SpeciesNotes } from "./SpeciesNotes";
import styles from "./MangoBookLeaf.module.css";

type MangoBookLeafProps = {
  data: SpeciesSteckbrief;
  meta: BookLeafMeta;
  sheet?: number;
  interactive?: boolean;
  language?: string;
  onPageCount?: (count: number) => void;
};

const CONTENT_LEAVES = 4;

function filled(value: string | null | undefined): string | null {
  const text = value?.trim();
  return text ? text : null;
}

function firstSentence(value: string | null): string | null {
  if (!value) return null;
  return value.split(/(?<=[.!?。])\s+/)[0]?.trim() || value;
}

function sentences(value: string | null, count: number): string | null {
  if (!value) return null;
  return value
    .split(/(?<=[.!?。])\s+/)
    .slice(0, count)
    .join(" ")
    .trim();
}

function sentenceMatch(value: string | null, pattern: RegExp): string | null {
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

function tasteScore(flavor: string | null, kind: "sweet" | "acid" | "aroma"): number {
  const text = (flavor ?? "").toLowerCase();
  if (kind === "sweet") {
    if (/sehr süß|very sweet/.test(text)) return 5;
    if (/süß|sweet/.test(text)) return 4;
    return 3;
  }
  if (kind === "acid") {
    if (/säuer|sauer|acid|citrus|zitrus/.test(text)) return 3;
    return 2;
  }
  if (/aroma|duft|pfirsich|ananas|floral/.test(text)) return 4;
  return 3;
}

function plateUrl(item: SpeciesMedia | null | undefined, failed: boolean): string | null {
  if (!item || failed) return null;
  return fruitMediaDisplayUrl(item.url, "medium") ?? item.url;
}

function DotScale({ label, value }: { label: string; value: number }) {
  return (
    <p className={styles.dotRow}>
      <span>{label}</span>
      <span className={styles.dotScale} aria-label={`${label} ${value} / 5`}>
        {[1, 2, 3, 4, 5].map((step) => (
          <span key={step} className={step <= value ? styles.dotOn : styles.dot} />
        ))}
      </span>
    </p>
  );
}

function FruitPlaceholder({ label }: { label: string }) {
  return (
    <div className={styles.placeholder} role="img" aria-label={label}>
      <svg viewBox="0 0 120 160" className={styles.placeholderArt} aria-hidden>
        <ellipse className={styles.placeholderGlow} cx="60" cy="138" rx="28" ry="7" />
        <path
          className={styles.placeholderFruit}
          d="M64 28c14 10 26 26 26 48 0 24-14 42-32 42S26 100 26 76c0-22 12-40 38-48Z"
        />
        <path className={styles.placeholderVein} d="M62 38c2 26 2 50 0 74" />
        <path className={styles.placeholderLeaf} d="M64 28c6-10 14-14 24-11-7 8-11 15-11 23" />
      </svg>
      <p className={styles.placeholderHint}>{label}</p>
    </div>
  );
}

function FruitSlot({
  src,
  alt,
  placeholder,
  onError,
}: {
  src: string | null;
  alt: string;
  placeholder: string;
  onError?: () => void;
}) {
  if (src) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={src} alt={alt} onError={onError} />
    );
  }
  return <FruitPlaceholder label={placeholder} />;
}

export function MangoBookLeaf({
  data,
  meta,
  sheet = 0,
  interactive = true,
  language = "de",
  onPageCount,
}: MangoBookLeafProps) {
  const copy = bookCopy(language);
  const locale = parseBookLanguage(language);
  const { species, profile, regions, media } = data;
  const cultivars = cultivarsForSpecies(species.id);
  const [gridSize, setGridSize] = useState<CultivarGridSize>(
    DK_BOOK_SPEC.cultivarGallery.defaultGridSize,
  );
  const choice = pickEditorialFruitPlate(media);
  const plate = choice.plate ?? MANGO_HERO_PLATE;
  const treePlate =
    media.find(
      (item) =>
        item.audit_category === "fruit_on_tree" &&
        (item.fruit_score == null || item.fruit_score >= 60),
    ) ?? MANGO_TREE_PLATE;
  const cutPlate =
    media.find(
      (item) =>
        item.audit_category === "cut_fruit" &&
        (item.fruit_score == null || item.fruit_score >= 60),
    ) ?? MANGO_CUT_PLATE;
  const seedPlate = MANGO_SEED_PLATE;
  const preview = plateUrl(plate, false) ?? "";
  const [src, setSrc] = useState(preview);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setSrc(preview);
    setFailed(false);
  }, [preview, plate?.url]);

  const cultivarPages = cultivarPageCount(cultivars, gridSize);
  const totalPages = CONTENT_LEAVES + cultivarPages;
  const page = Math.min(Math.max(sheet, 0), Math.max(totalPages - 1, 0));
  const cultivarIndex = page - CONTENT_LEAVES;
  const showingCultivars = cultivarIndex >= 0;
  const photoSrc = plate && !failed ? src || plate.url : plateUrl(MANGO_HERO_PLATE, false);
  const treeSrc = plateUrl(treePlate, false);
  const cutSrc = plateUrl(cutPlate, false);
  const seedSrc = plateUrl(seedPlate, false);
  const bookPage = Math.max(meta.pageNumber, 1) + page;
  const de = locale === "de";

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

  const flavor = filled(profile.flavor_notes);
  const hook = firstSentence(flavor);
  const culinary = firstSentence(filled(profile.best_use));
  const overview = sentences(flavor, 2);
  const tasteNote = sentences(flavor, 2);
  const cutNote = firstSentence(filled(profile.prep_tip));
  const seedNote =
    filled(profile.seed_count_notes) ??
    sentenceMatch(flavor, /samen|kern|seed/i);
  const juiceNote =
    sentenceMatch(filled(profile.best_use), /saft|smoothie|juice/i) ?? culinary;
  const preserveNote =
    sentenceMatch(filled(profile.best_use), /chutney|dessert|marmel|einkochen|preserve/i) ??
    culinary;
  const prep = sentences(filled(profile.prep_tip), 2);
  const pairings = sentences(filled(profile.pairings_notes), 2);
  const warning =
    sentenceMatch(flavor, /nicht essbar|nicht zum Verzehr|inedible|do not eat/i) ??
    sentenceMatch(filled(profile.prep_tip), /schale|nicht essbar/i);
  const nativeNames = regions
    .filter((entry) => entry.relation === "native" && entry.region?.region_type !== "continent")
    .map((entry) => entry.region?.name_de || entry.region?.name)
    .filter((value): value is string => Boolean(value));
  const origin =
    nativeNames.length > 0
      ? de
        ? `Heimisch in ${nativeNames.join(", ")}.`
        : `Native to ${nativeNames.join(", ")}.`
      : firstSentence(filled(profile.distribution));
  const garden = sentences(filled(profile.care_notes), 2);
  const fruitPending = de ? "Fruchtfoto folgt" : "Fruit photo pending";
  const cutPending = de ? "Anschnitt folgt" : "Cross-section pending";
  const seedPending = de ? "Samen folgt" : "Seed photo pending";
  const showFixedHead = page !== 0;

  return (
    <div className={styles.stage} data-mango-leaf="">
      <article className={styles.frame} data-dk-sheet={page + 1}>
        <div className={styles.topRule}>
          <span>{de ? "Fruitimap Field Guide" : "Fruitimap Field Guide"}</span>
          <span>{bookPage}</span>
        </div>

        {showFixedHead ? (
          <header className={styles.head}>
            <h1 className={styles.title}>Mango</h1>
            <p className={styles.latin}>{species.scientific_name}</p>
          </header>
        ) : null}

        <div className={styles.body}>
          {showingCultivars ? (
            <>
              <div className={styles.gridBar}>
                <p className={styles.sectionTitle}>{de ? "Sorten" : "Cultivars"}</p>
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
                      {item.imageUrl || mangoCultivarImage(item.name) ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={item.imageUrl || mangoCultivarImage(item.name) || ""}
                          alt={item.name}
                        />
                      ) : de ? (
                        "Bild folgt"
                      ) : (
                        "Image pending"
                      )}
                    </div>
                    <figcaption className={styles.tileName}>{item.name}</figcaption>
                  </figure>
                ))}
              </div>
            </>
          ) : null}

          {!showingCultivars && page === 0 ? (
            <>
              <figure className={styles.heroPhoto}>
                <div className={styles.heroBox}>
                  <FruitSlot
                    src={photoSrc}
                    alt={plate?.alt_text || plate?.caption || species.scientific_name}
                    placeholder={fruitPending}
                    onError={() => {
                      if (plate?.url && src !== plate.url) {
                        setSrc(plate.url);
                        return;
                      }
                      setFailed(true);
                    }}
                  />
                </div>
                {plate && fruitPlateCredit(plate) ? (
                  <figcaption className={styles.caption}>{fruitPlateCredit(plate)}</figcaption>
                ) : (
                  <figcaption className={styles.caption}>
                    {de ? "Fruchtfoto folgt · 3:4-Platzhalter" : "Fruit photo pending · 3:4 placeholder"}
                  </figcaption>
                )}
              </figure>
              <div className={styles.signetBar}>
                <p className={styles.signet}>
                  <span className={styles.signetLabel}>{copy.legendGrowth}</span>
                  <span className={styles.signetValue}>{growthText(profile.growth_forms, copy)}</span>
                </p>
                <p className={styles.signet}>
                  <span className={styles.usda}>
                    {usdaLabel(profile.usda_hardiness_zones, copy.usdaUnknown)}
                  </span>
                </p>
                <p className={styles.signet}>
                  <span className={styles.signetLabel}>{copy.legendUse}</span>
                  <span className={styles.signetValue}>{useText(profile.uses, copy)}</span>
                </p>
              </div>
              <header className={styles.heroHead}>
                <h1 className={styles.title}>Mango</h1>
                <p className={styles.latin}>{species.scientific_name}</p>
              </header>
              {hook ? <p className={styles.hook}>{hook}</p> : null}
              <div className={styles.cols}>
                <div>
                  <h2 className={styles.colTitle}>
                    {de ? "Überblick & Herkunft" : "Overview & origin"}
                  </h2>
                  {origin ? <p className={styles.prose}>{origin}</p> : null}
                  {overview ? <p className={styles.prose}>{overview}</p> : null}
                </div>
                <div>
                  <h2 className={styles.colTitle}>
                    {de ? "Küche & Ernte" : "Kitchen & harvest"}
                  </h2>
                  {culinary ? <p className={styles.prose}>{culinary}</p> : null}
                </div>
              </div>
            </>
          ) : null}

          {!showingCultivars && page === 1 ? (
            <>
              <h2 className={styles.sectionTitle}>{copy.tasteAroma}</h2>
              <div className={styles.notesLayout}>
                <figure className={styles.detailPhoto}>
                  <div className={styles.detailBox}>
                    <FruitSlot
                      src={treeSrc || photoSrc}
                      alt={treePlate.alt_text || species.scientific_name}
                      placeholder={fruitPending}
                    />
                  </div>
                </figure>
                <div className={styles.callouts}>
                  <svg className={styles.calloutLines} viewBox="0 0 80 180" aria-hidden>
                    <path d="M4 46 C 28 46, 36 38, 58 38" />
                    <path d="M4 128 C 28 128, 36 136, 58 136" />
                    <circle cx="4" cy="46" r="2.2" />
                    <circle cx="4" cy="128" r="2.2" />
                  </svg>
                  <div className={styles.callout}>
                    <div className={styles.calloutCircle}>
                      <FruitSlot
                        src={cutSrc}
                        alt={de ? "Anschnitt" : "Cross-section"}
                        placeholder={cutPending}
                      />
                    </div>
                    <p className={styles.slotLabel}>{de ? "Anschnitt" : "Cross-section"}</p>
                    {cutNote ? <p className={styles.prose}>{cutNote}</p> : null}
                  </div>
                  <div className={styles.callout}>
                    <div className={styles.calloutCircle}>
                      <FruitSlot
                        src={seedSrc}
                        alt={de ? "Samen" : "Seed"}
                        placeholder={seedPending}
                      />
                    </div>
                    <p className={styles.slotLabel}>{de ? "Samen" : "Seed"}</p>
                    {seedNote ? <p className={styles.prose}>{seedNote}</p> : null}
                  </div>
                </div>
              </div>
              <div className={styles.dots}>
                <DotScale label={de ? "Süße" : "Sweetness"} value={tasteScore(flavor, "sweet")} />
                <DotScale label={de ? "Säure" : "Acidity"} value={tasteScore(flavor, "acid")} />
                <DotScale label={de ? "Aroma" : "Aroma"} value={tasteScore(flavor, "aroma")} />
              </div>
              {tasteNote ? <p className={styles.prose}>{tasteNote}</p> : null}
            </>
          ) : null}

          {!showingCultivars && page === 2 ? (
            <>
              <h2 className={styles.sectionTitle}>{de ? "Küche" : "Kitchen"}</h2>
              <div className={styles.strip}>
                {[
                  { label: de ? "Roh" : "Raw", note: culinary, src: photoSrc },
                  { label: de ? "Saft" : "Juice", note: juiceNote, src: treeSrc || photoSrc },
                  { label: de ? "Einkochen" : "Preserve", note: preserveNote, src: cutSrc || photoSrc },
                ].map((item) => (
                  <figure key={item.label} className={styles.stripItem}>
                    <div className={styles.stripBox}>
                      <FruitSlot
                        src={item.src}
                        alt={item.label}
                        placeholder={fruitPending}
                      />
                    </div>
                    <figcaption className={styles.slotLabel}>{item.label}</figcaption>
                    {item.note ? <p className={styles.prose}>{item.note}</p> : null}
                  </figure>
                ))}
              </div>
              <div className={styles.cols}>
                <div>
                  <h2 className={styles.colTitle}>{copy.preparation}</h2>
                  {prep ? <p className={styles.prose}>{prep}</p> : null}
                </div>
                <div>
                  <h2 className={styles.colTitle}>{copy.pairings}</h2>
                  {pairings ? <p className={styles.prose}>{pairings}</p> : null}
                </div>
              </div>
              {warning ? <p className={styles.warning}>{warning}</p> : null}
            </>
          ) : null}

          {!showingCultivars && page === 3 ? (
            <div className={styles.mapLeaf}>
              <h2 className={styles.sectionTitle}>
                {de ? "Herkunft & Anbau" : "Origin & cultivation"}
              </h2>
              <div className={styles.mapWrap}>
                <DistributionMiniMap
                  regions={regions}
                  distribution={filled(profile.distribution)}
                  language={language}
                  splitNativeCultivation
                />
              </div>
              <div className={styles.legendRow}>
                <span>
                  <i className={styles.swatchNative} />
                  {de ? "Ursprung" : "Native"}
                </span>
                <span>
                  <i className={styles.swatchGrown} />
                  {de ? "Anbau" : "Cultivation"}
                </span>
              </div>
              <div className={styles.cols}>
                <div>
                  <h2 className={styles.colTitle}>{de ? "Herkunft" : "Origin story"}</h2>
                  {origin ? <p className={styles.prose}>{origin}</p> : null}
                </div>
                <div>
                  <h2 className={styles.colTitle}>{de ? "Garten-Fakten" : "Gardening facts"}</h2>
                  {garden ? <p className={styles.prose}>{garden}</p> : null}
                </div>
              </div>
            </div>
          ) : null}
        </div>

        <div className={styles.bottomRule}>
          <span>Fruitimap</span>
          <span>{bookPage}</span>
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
