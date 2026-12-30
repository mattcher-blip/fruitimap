"use client";

import { useEffect, useState } from "react";
import { bookCopy } from "@/lib/book-copy";
import { parseBookLanguage, pickVernacularName } from "@/lib/book-sort";
import {
  fruitMediaDisplayUrl,
  fruitPlateCredit,
  pickFruitPlate,
} from "@/lib/fruit-media";
import { MUSTER_PAGE_COUNT, musterTitle } from "@/lib/muster-pages";
import type { SpeciesSteckbrief } from "@/lib/species";
import type { BookLeafMeta } from "@/lib/catalog/types";
import { BookLeafActions } from "./BookLeafActions";
import { DistributionMiniMap } from "./DistributionMiniMap";
import { PhotoPlaceholder } from "./PhotoPlaceholder";
import { SpeciesNotes } from "./SpeciesNotes";
import styles from "./MusterLeaf.module.css";

type MusterLeafProps = {
  data: SpeciesSteckbrief;
  meta: BookLeafMeta;
  sheet?: number;
  interactive?: boolean;
  language?: string;
};

function filled(value: string | null | undefined): string | null {
  const text = value?.trim();
  return text ? text : null;
}

function clip(value: string | null, max: number): string | null {
  if (!value) return null;
  return value.length > max ? `${value.slice(0, max - 1).trim()}…` : value;
}

function usdaLabel(zones: number[], unknownLabel: string): string {
  if (!zones.length) return unknownLabel;
  const min = Math.min(...zones);
  const max = Math.max(...zones);
  return min === max ? `USDA ${min}` : `USDA ${min}–${max}`;
}

function growthText(
  forms: string[],
  copy: ReturnType<typeof bookCopy>,
): string {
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

export function MusterLeaf({
  data,
  meta,
  sheet = 0,
  interactive = true,
  language = "de",
}: MusterLeafProps) {
  const copy = bookCopy(language);
  const { species, family, genus, profile, vernacular_names, regions, media } = data;
  const page = Math.min(Math.max(sheet, 0), MUSTER_PAGE_COUNT - 1);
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
  const plate = pickFruitPlate(media);
  const preview = fruitMediaDisplayUrl(plate?.url, "medium") ?? plate?.url ?? "";
  const [src, setSrc] = useState(preview);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setSrc(preview);
    setFailed(false);
  }, [preview, plate?.url]);

  const flavor = filled(profile.flavor_notes);
  const bestUse = filled(profile.best_use);
  const prep = filled(profile.prep_tip);
  const pairings = filled(profile.pairings_notes);
  const care = filled(profile.care_notes);
  const season = filled(profile.fruiting_season);
  const where = filled(profile.where_to_find) ?? filled(profile.distribution);
  const safetySource = [flavor, bestUse, prep].find((text) =>
    text ? /nicht essbar|nicht verzehren|giftig|toxisch|do not eat|inedible/i.test(text) : false,
  );
  const safety = safetySource
    ? clip(
        safetySource.split(/(?<=[.!?])\s+/).find((part) =>
          /nicht essbar|nicht verzehren|giftig|toxisch|do not eat|inedible/i.test(part),
        ) ?? safetySource,
        140,
      )
    : null;

  return (
    <article className={styles.sheet} data-muster-sheet={page + 1}>
      <div className={styles.topRule}>
        <span>Fruitimap</span>
        <span>
          {copy.page} {meta.pageNumber} · {page + 1}/{MUSTER_PAGE_COUNT}
        </span>
      </div>
      <header className={styles.head}>
        <h1 className={styles.title}>{title}</h1>
        <p className={styles.latin}>{species.scientific_name}</p>
      </header>

      <div className={styles.body}>
        {page === 0 ? (
          <>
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
                  <figcaption className={styles.caption}>{fruitPlateCredit(plate)}</figcaption>
                ) : null}
              </figure>
              <div className={styles.icons}>
                <p className={styles.iconRow}>
                  <span className={styles.iconMark}>
                    <HabitGlyph />
                  </span>
                  <span>
                    <span className={styles.iconLabel}>{copy.legendGrowth}</span>
                    <span className={styles.iconValue}>{growthText(profile.growth_forms, copy)}</span>
                  </span>
                </p>
                <p className={styles.iconRow}>
                  <span className={styles.usda}>{usdaLabel(profile.usda_hardiness_zones, copy.usdaUnknown)}</span>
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
                    <span className={styles.iconValue}>{useText(profile.uses, copy)}</span>
                  </span>
                </p>
              </div>
            </div>
            {flavor ? <p className={styles.hook}>{clip(flavor, 220)}</p> : null}
          </>
        ) : null}

        {page === 1 ? (
          <section className={styles.section}>
            <h2 className={styles.sectionTitle}>{copy.tasteAroma}</h2>
            {flavor ? <p className={styles.prose}>{clip(flavor, 360)}</p> : null}
            {bestUse ? (
              <p className={styles.fact}>
                <strong>{copy.bestUse}. </strong>
                {clip(bestUse, 240)}
              </p>
            ) : null}
          </section>
        ) : null}

        {page === 2 ? (
          <section className={styles.section}>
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
            {prep ? <p className={styles.prose}>{clip(prep, 280)}</p> : null}
            {pairings ? (
              <p className={styles.fact}>
                <strong>{copy.pairings}. </strong>
                {clip(pairings, 180)}
              </p>
            ) : null}
            {safety ? <p className={styles.safety}>{safety}</p> : null}
          </section>
        ) : null}

        {page === 3 ? (
          <>
            <section className={styles.section}>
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
              {care ? <p className={styles.prose}>{clip(care, 160)}</p> : null}
            </section>
            <section className={styles.section}>
              <h2 className={styles.sectionTitle}>{copy.distribution}</h2>
              <div className={styles.mapWrap}>
                <DistributionMiniMap
                  regions={regions}
                  distribution={filled(profile.distribution)}
                  language={language}
                />
              </div>
              {where && regions.length === 0 ? (
                <p className={styles.prose}>{clip(where, 90)}</p>
              ) : null}
            </section>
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
          </>
        ) : null}
      </div>

      <div className={styles.bottomRule}>
        <span>{family.scientific_name}</span>
        <span>
          {page + 1} / {MUSTER_PAGE_COUNT}
        </span>
      </div>
    </article>
  );
}
