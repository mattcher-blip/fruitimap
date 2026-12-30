"use client";

import Link from "next/link";
import type { MouseEvent, ReactNode } from "react";
import { type SpeciesSteckbrief } from "@/lib/species";
import type { BookLeafMeta } from "@/lib/catalog/types";
import { bookCopy } from "@/lib/book-copy";
import { resolveBookPaint } from "@/lib/book-colors";
import {
  DEFAULT_BOOK_SORT,
  parseBookLanguage,
  pickVernacularName,
  vernacularNamesForFallback,
  type BookSortMode,
} from "@/lib/book-sort";
import type { FilterValues } from "@/lib/filters";
import {
  missingTraits,
  resolveDataTier,
  resolveReviewStatus,
} from "@/lib/data-tiers";
import { fruitPlateCredit, pickFruitPlate } from "@/lib/fruit-media";
import { BOOK_EDGE_GREEN } from "@/lib/book-curation";
import { bookPageHref, withBookLanguage } from "@/lib/book-pages";
import { recipesForSpecies } from "@/lib/recipes";
import { getSamplePage } from "@/lib/sample-pages";
import { BookLeafActions } from "./BookLeafActions";
import { BookPageKicker } from "./BookPageKicker";
import { useBookReaderNav } from "./BookReaderContext";
import { DistributionMiniMap } from "./DistributionMiniMap";
import { FruitPlate } from "./FruitPlate";
import { SpeciesNotes } from "./SpeciesNotes";
import styles from "./ArtSteckbrief.module.css";

type ArtSteckbriefProps = {
  data: SpeciesSteckbrief;
  meta: BookLeafMeta;
  interactive?: boolean;
  onPrev?: () => void;
  onNext?: () => void;
  sort?: BookSortMode;
  filters?: FilterValues;
  language?: string;
};

const WARNING_PATTERN =
  /giftig|toxisch|allergen|unverträglich|nicht roh|nicht verzehren|cyanid|blausäure|warnhinweis|vorsicht|reizend|toxic|poison|cyanide|do not eat|should not be eaten|should not be consumed|not to consume|not edible|caution|warning|tóxic|tòxic|veneno|venen|no comer|precaución|toxique|vénéne|ne pas (?:consommer|manger)|tossic|velen|non mangiare|有毒|猛毒|毒性|青酸|食べない|(?<!無)毒|注意/i;

function filledText(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

function formatRange(
  min: number | null | undefined,
  max: number | null | undefined,
  unit: string,
): string | null {
  if (min == null && max == null) return null;
  if (min != null && max != null) return `${min}–${max} ${unit}`;
  return `${min ?? max} ${unit}`;
}

function warningTexts(data: SpeciesSteckbrief, sampleNote?: string | null): string[] {
  const candidates = [
    data.profile.flavor_notes,
    data.profile.best_use,
    data.profile.prep_tip,
    data.profile.pairings_notes,
    data.profile.pollination_notes,
    data.profile.care_notes,
    data.profile.storage_notes,
    data.profile.unique_feature,
    data.species.description,
    sampleNote,
    ...data.profile.uses,
  ];
  const seen = new Set<string>();
  return candidates
    .map((value) => filledText(value ?? null))
    .filter((value): value is string => {
      if (!value || !WARNING_PATTERN.test(value) || seen.has(value)) return false;
      seen.add(value);
      return true;
    });
}

function LeafSection({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className={styles.leafSection}>
      <h2 className={styles.proseTitle}>{title}</h2>
      {children}
    </section>
  );
}

function Fact({ label, value }: { label: string; value: ReactNode }) {
  if (value == null || value === "") return null;
  return (
    <p className={styles.proseText}>
      <strong>{label}. </strong>
      {value}
    </p>
  );
}

function regionLabel(
  region: SpeciesSteckbrief["regions"][number]["region"],
  language: string,
): string | null {
  if (!region) return null;
  if (language === "de") return region.name_de ?? region.name;
  return region.name ?? region.name_de;
}

export function ArtSteckbrief({
  data,
  meta,
  interactive = true,
  onPrev,
  onNext,
  sort = DEFAULT_BOOK_SORT,
  filters,
  language = "de",
}: ArtSteckbriefProps) {
  const readerNav = useBookReaderNav();
  const copy = bookCopy(language);
  const { species, family, genus, profile, vernacular_names, synonyms, regions, related, media } =
    data;

  function jumpRelated(event: MouseEvent<HTMLAnchorElement>, speciesId: string) {
    if (!readerNav || !interactive) return;
    event.preventDefault();
    readerNav.jumpToSpecies(speciesId);
  }

  const sample = getSamplePage(species.scientific_name);
  const pillLanguage = parseBookLanguage(language);
  const preferredName =
    pickVernacularName(
      vernacular_names.filter((item) => {
        const code = (item.language_code ?? "").trim().toLowerCase();
        if (!code) return true;
        return (
          code === pillLanguage ||
          code.startsWith(`${pillLanguage}-`) ||
          code.startsWith(`${pillLanguage}_`)
        );
      }),
      pillLanguage,
    ) || undefined;
  const displayNames = vernacularNamesForFallback(vernacular_names, language);

  const bookPaint = resolveBookPaint({
    sort,
    filters,
    familyName: family.scientific_name,
    usdaZones: profile.usda_hardiness_zones,
    tastes: profile.tastes,
  });
  const fruitColor = bookPaint.fill;
  const usda = new Set(profile.usda_hardiness_zones);
  const hasPhoto = Boolean(pickFruitPlate(media));
  const dataTier = resolveDataTier(species.scientific_name, profile.data_tier);
  const reviewStatus = resolveReviewStatus(profile, profile.review_status);
  const gaps = missingTraits(profile, hasPhoto);
  const countries = regions
    .filter(
      (r) =>
        r.region?.region_type === "country" || r.region?.region_type === "area",
    )
    .map((r) => regionLabel(r.region, language))
    .filter(Boolean);

  const badgeLabel =
    bookPaint.dimension === "usda"
      ? profile.usda_hardiness_zones.length
        ? `USDA ${profile.usda_hardiness_zones.join(", ")}`
        : copy.usdaOpen
      : bookPaint.dimension === "flavor"
        ? profile.tastes.length
          ? profile.tastes.map((taste) => copy.tasteLabels[taste] ?? taste).join(", ")
          : copy.tasteOpen
        : preferredName || null;
  const tasteLabels = profile.tastes.map((taste) => copy.tasteLabels[taste] ?? taste);
  const tastingNote = filledText(sample?.tastingNote);
  const uniqueFeature = filledText(profile.unique_feature);
  const storageNotes = filledText(profile.storage_notes);
  const bestUse = filledText(profile.best_use);
  const prepTip = filledText(profile.prep_tip);
  const flavorNotes = filledText(profile.flavor_notes);
  const fruitSummary = filledText(profile.fruit_summary);
  const usageAndWarnings = filledText(profile.usage_and_warnings);
  const harvestPath = filledText(profile.harvest_path);
  const careAndHabitat = filledText(profile.care_and_habitat);
  const accordionMeta =
    profile.accordion_meta && typeof profile.accordion_meta === "object"
      ? (profile.accordion_meta as {
          synonyms?: string[];
          sources?: string[];
          taxonomy?: {
            family?: string;
            genus?: string;
            scientific_name?: string;
            authorship?: string | null;
          };
        })
      : null;
  const pairingsNotes = filledText(profile.pairings_notes);
  const pollinationNotes = filledText(profile.pollination_notes);
  const careNotes = filledText(profile.care_notes);
  const description = filledText(species.description);
  const sampleDescription = filledText(sample?.description);
  const whereToFind = filledText(profile.where_to_find);
  const distribution = filledText(sample?.origin ?? profile.distribution);
  const fruitSize =
    filledText(profile.size_label) ||
    formatRange(profile.fruit_size_cm_min, profile.fruit_size_cm_max, "cm");
  const fruitSizeDetail =
    filledText(profile.size_label) &&
    (profile.fruit_size_cm_min != null || profile.fruit_size_cm_max != null)
      ? `${profile.size_label} · ${formatRange(profile.fruit_size_cm_min, profile.fruit_size_cm_max, "cm")}`
      : fruitSize;
  const seedInfo =
    filledText(profile.seed_count_notes) ||
    formatRange(profile.seed_count_min, profile.seed_count_max, copy.seedsUnit);
  const usesLabel = profile.uses.length
    ? profile.uses.map((use) => copy.useLabels[use] ?? use.replaceAll("_", " ")).join(", ")
    : null;
  const usedParts = profile.used_parts.length
    ? profile.used_parts.map((part) => copy.partLabels[part] ?? part).join(", ")
    : null;
  const shelfLife = formatRange(
    profile.shelf_life_days_min,
    profile.shelf_life_days_max,
    copy.daysUnit,
  );
  const warnings = warningTexts(data, sample?.tastingNote);
  const recipes = recipesForSpecies(species.id);
  const plantHeight = formatRange(profile.plant_height_m_min, profile.plant_height_m_max, "m");
  const growthLabel = profile.growth_forms.length
    ? profile.growth_forms.map((form) => copy.growthLabels[form] ?? form).join(", ")
    : null;
  const germination = formatRange(
    profile.germination_days_min,
    profile.germination_days_max,
    copy.daysUnit,
  );

  const showTaste = Boolean(
    tasteLabels.length ||
      tastingNote ||
      uniqueFeature ||
      flavorNotes ||
      bestUse ||
      prepTip,
  );
  const mediaSources = media
    .map((item) =>
      [item.source_name ?? item.source, fruitPlateCredit(item)]
        .filter(Boolean)
        .join(" · "),
    )
    .filter(Boolean);
  const showFruit = Boolean(
    profile.colors.length || fruitSizeDetail || seedInfo || shelfLife || fruitSummary,
  );
  const showUse = Boolean(
    usesLabel || usedParts || shelfLife || storageNotes || warnings.length || usageAndWarnings,
  );
  const showKitchen = Boolean(pairingsNotes || related.length || recipes.length);
  const showHarvest = Boolean(
    profile.years_to_fruit != null ||
      profile.self_fertile != null ||
      pollinationNotes ||
      filledText(profile.fruiting_season) ||
      profile.seed_type ||
      germination ||
      harvestPath,
  );
  const showCare = true;
  const showBotany = Boolean(
    synonyms.length ||
      displayNames.length ||
      description ||
      sampleDescription ||
      family.scientific_name ||
      genus.scientific_name ||
      !sample,
  );

  return (
    <article key={species.id} className={styles.leaf}>
      {data.bookPlate?.isBookmarkedDogEar ? (
        <span className={styles.dogEar} aria-hidden />
      ) : null}
      <span
        className={styles.edgeTab}
        style={{
          background: data.bookPlate?.groupColorHex || BOOK_EDGE_GREEN,
          boxShadow: `-8px 0 18px color-mix(in srgb, ${data.bookPlate?.groupColorHex || BOOK_EDGE_GREEN} 45%, transparent)`,
        }}
        title={profile.colors[0] ?? copy.colorOpen}
        aria-hidden
      />

      <header className={styles.leafHead}>
        <div className={styles.headTop}>
          <BookPageKicker meta={meta} language={language} />
        </div>
        <p className={styles.kicker}>
          {family.scientific_name}
          {family.name_de ? ` · ${family.name_de}` : ""} · {genus.scientific_name}
        </p>
        {badgeLabel ? (
          <p
            className={styles.dimensionBadge}
            style={{
              background: bookPaint.fill,
              color: bookPaint.ink,
              borderColor: bookPaint.border,
            }}
          >
            {badgeLabel}
          </p>
        ) : null}
        {preferredName && badgeLabel !== preferredName ? (
          <p className={styles.vernacular}>{preferredName}</p>
        ) : null}
        <h1 className={styles.title}>{species.scientific_name}</h1>
        {species.authorship && <p className={styles.author}>{species.authorship}</p>}
      </header>

      <FruitPlate
        media={media}
        scientificName={species.scientific_name}
        family={family.scientific_name}
        genus={genus.scientific_name}
      />

      {showTaste && (
        <LeafSection title={copy.tasteAroma}>
          {tasteLabels.length > 0 && (
            <Fact label={copy.sweetnessAcidAroma} value={tasteLabels.join(", ")} />
          )}
          <Fact label={copy.tastingTexture} value={tastingNote} />
          <Fact label={copy.flavorNote} value={flavorNotes} />
          <Fact label={copy.bestUse} value={bestUse} />
          <Fact label={copy.preparation} value={prepTip} />
          <Fact label={copy.uniqueFeature} value={uniqueFeature} />
        </LeafSection>
      )}

      {showFruit && (
        <LeafSection title={copy.theFruit}>
          <Fact label={copy.theFruit} value={fruitSummary} />
          {profile.colors.length > 0 && (
            <Fact label={copy.peelColor} value={profile.colors.join(", ")} />
          )}
          <Fact label={copy.kernelsSeeds} value={seedInfo} />
          <Fact label={copy.sizeScale} value={fruitSizeDetail} />
          <Fact label={copy.shelfLife} value={shelfLife} />
        </LeafSection>
      )}

      {showUse && (
        <LeafSection title={copy.use}>
          <Fact label={copy.use} value={usageAndWarnings} />
          <Fact label={copy.kitchen} value={usesLabel} />
          <Fact label={copy.usedParts} value={usedParts} />
          <Fact label={copy.shelfLife} value={shelfLife} />
          <Fact label={copy.storage} value={storageNotes} />
          {warnings.map((warning) => (
            <p key={warning} className={styles.warningNote}>
              <strong>{copy.hint}. </strong>
              {warning}
            </p>
          ))}
        </LeafSection>
      )}

      {showKitchen && (
        <LeafSection title={copy.kitchenCorner}>
          <Fact label={copy.pairings} value={pairingsNotes} />
          {related.map((item) => (
            <p key={item.id} className={styles.proseText}>
              <Link
                href={bookPageHref(item.id, language)}
                onClick={(event) => jumpRelated(event, item.id)}
              >
                {item.scientific_name}
              </Link>
              {" — "}
              {copy.relatedBlurb}
            </p>
          ))}
          {recipes.map((recipe) => (
            <p key={recipe.id} className={styles.proseText}>
              <strong>{recipe.title}. </strong>
              {recipe.summary}
            </p>
          ))}
          <p className={styles.proseText}>
            {copy.herbNote}{" "}
            <Link href={`/frucht-pairing?species=${encodeURIComponent(species.id)}`}>
              {copy.openPairing}
            </Link>
            {" · "}
            <Link href={`/rezepte?species=${encodeURIComponent(species.id)}`}>
              {copy.recipes}
            </Link>
          </p>
        </LeafSection>
      )}

      {showHarvest && (
        <LeafSection title={copy.pathToHarvest}>
          <Fact label={copy.pathToHarvest} value={harvestPath} />
          {profile.years_to_fruit != null && (
            <Fact
              label={copy.yearsToFruit}
              value={`${profile.years_to_fruit} ${copy.yearsUnit}`}
            />
          )}
          {profile.self_fertile != null && (
            <Fact
              label={copy.pollination}
              value={profile.self_fertile ? copy.selfFertile : copy.notSelfFertile}
            />
          )}
          <Fact label={copy.pollinationNote} value={pollinationNotes} />
          <Fact label={copy.fruitingSeason} value={filledText(profile.fruiting_season)} />
          {profile.seed_type && (
            <Fact
              label={copy.seedPropagation}
              value={copy.seedTypeLabels[profile.seed_type] ?? profile.seed_type}
            />
          )}
          <Fact label={copy.germination} value={germination} />
        </LeafSection>
      )}

      {showCare && (
        <LeafSection title={copy.treeCare}>
          <Fact label={copy.treeCare} value={careAndHabitat} />
          <Fact label={copy.care} value={careNotes} />
          <Fact label={copy.growthForm} value={growthLabel} />
          <Fact label={copy.height} value={plantHeight} />
          {profile.usda_hardiness_zones.length > 0 && (
            <div className={styles.usdaBlock}>
              <p className={styles.miniLabel}>{copy.usdaZones}</p>
              <div className={styles.usdaScale} role="img" aria-label={copy.usdaZonesAria}>
                {Array.from({ length: 13 }, (_, i) => {
                  const zone = i + 1;
                  const on = usda.has(zone);
                  return (
                    <span
                      key={zone}
                      className={on ? `${styles.usdaCell} ${styles.usdaOn}` : styles.usdaCell}
                      title={`${copy.zone} ${zone}`}
                    >
                      {zone}
                    </span>
                  );
                })}
              </div>
              <p className={styles.usdaMeta}>
                {copy.zone} {profile.usda_hardiness_zones.join(", ")}
              </p>
            </div>
          )}
          <DistributionMiniMap
            regions={regions}
            distribution={distribution}
            language={language}
          />
          <Fact label={copy.whereToFind} value={whereToFind} />
          {countries.length > 0 && (
            <details key={`${species.id}-countries`} className={styles.fold}>
              <summary>
                {copy.countriesRegions} · {countries.length}
              </summary>
              <p className={styles.foldList}>{countries.join(", ")}</p>
            </details>
          )}
          {profile.seed_type && (
            <Fact
              label={copy.propagation}
              value={[
                copy.seedTypeLabels[profile.seed_type] ?? profile.seed_type,
                germination ? `${copy.germinationTime} ${germination}` : null,
                profile.germination_rate_pct != null
                  ? `${copy.germinationRate} ${profile.germination_rate_pct} %`
                  : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            />
          )}
        </LeafSection>
      )}

      {interactive && (
        <SpeciesNotes
          speciesId={species.id}
          scientificName={species.scientific_name}
          language={language}
        />
      )}

      <details key={`${species.id}-more`} className={styles.fold}>
        <summary>{copy.morePaths}</summary>
        <div className={styles.foldBody}>
          <Link href={`/rezepte?species=${encodeURIComponent(species.id)}`}>{copy.recipes}</Link>
          <Link href={`/kladogramm?genus=${encodeURIComponent(genus.scientific_name)}`}>
            {copy.cladogram}
          </Link>
          <Link href={`/frucht-pairing?species=${encodeURIComponent(species.id)}`}>
            {copy.pairing}
          </Link>
          <Link href={withBookLanguage("/frucht-buch/notizblock", language)}>{copy.notebook}</Link>
          <Link href={withBookLanguage("/frucht-buch/wunschliste", language)}>
            {copy.wishlistPage}
          </Link>
        </div>
      </details>

      {showBotany && (
        <details key={`${species.id}-botany`} className={styles.fold}>
          <summary>{copy.botanyTaxonomy}</summary>
          <div className={styles.foldGrid}>
            {!sample && (
              <p className={styles.dataStatus} role="status">
                {dataTier === 1 ? copy.tier1 : copy.tier2}
                {reviewStatus === "needs_review" ? ` · ${copy.reviewNeeded}` : ` · ${copy.traitsChecked}`}
                {gaps.length > 0
                  ? ` · ${gaps.map((gap) => copy.missingTraitLabels[gap] ?? gap).join(" · ")}`
                  : ""}
              </p>
            )}
            <Fact label={copy.family} value={family.scientific_name} />
            <Fact
              label={copy.genus}
              value={
                genus.name_de
                  ? `${genus.scientific_name} · ${genus.name_de}`
                  : genus.scientific_name
              }
            />
            <Fact label={copy.species} value={species.scientific_name} />
            {species.authorship && <Fact label={copy.authors} value={species.authorship} />}
            {species.rank && <Fact label={copy.rank} value={species.rank} />}
            {displayNames.length > 0 && (
              <Fact
                label={copy.names}
                value={displayNames.map((name) => name.name).join(", ")}
              />
            )}
            {synonyms.length > 0 && (
              <details key={`${species.id}-synonyms`} className={styles.fold}>
                <summary>
                  {copy.synonyms} · {synonyms.length}
                </summary>
                <p className={styles.foldList}>
                  {synonyms.map((synonym) => synonym.synonym_name).join(", ")}
                </p>
              </details>
            )}
            {(description || sampleDescription) && (
              <Fact label={copy.description} value={description ?? sampleDescription} />
            )}
            {profile.rarity && (
              <Fact
                label={copy.rarity}
                value={copy.rarityLabels[profile.rarity] ?? profile.rarity}
              />
            )}
            {mediaSources.length > 0 && (
              <Fact label={copy.sources} value={mediaSources.join(" · ")} />
            )}
            {accordionMeta?.sources?.length ? (
              <Fact label={copy.sources} value={accordionMeta.sources.join(" · ")} />
            ) : null}
            {accordionMeta?.synonyms?.length ? (
              <Fact label={copy.synonyms} value={accordionMeta.synonyms.join(", ")} />
            ) : null}
            {accordionMeta?.taxonomy ? (
              <Fact
                label={copy.botanyTaxonomy}
                value={[
                  accordionMeta.taxonomy.family,
                  accordionMeta.taxonomy.genus,
                  accordionMeta.taxonomy.scientific_name,
                  accordionMeta.taxonomy.authorship,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              />
            ) : null}
          </div>
        </details>
      )}

      {interactive && (
        <BookLeafActions
          speciesId={species.id}
          scientificName={species.scientific_name}
          language={language}
        />
      )}

      <footer className={styles.leafFoot}>
        {meta.prevId ? (
          onPrev ? (
            <button type="button" className={styles.pageBtn} onClick={onPrev} aria-label={copy.prevPage}>
              <span className={styles.footFull}>{copy.prevPage}</span>
              <span className={styles.footShort}>{copy.back}</span>
            </button>
          ) : (
            <Link href={bookPageHref(meta.prevId, language)} className={styles.pageLink} aria-label={copy.prevPage}>
              <span className={styles.footFull}>{copy.prevPage}</span>
              <span className={styles.footShort}>{copy.back}</span>
            </Link>
          )
        ) : onPrev ? (
          <button type="button" className={styles.pageBtn} onClick={onPrev} aria-label={copy.toFront}>
            <span className={styles.footFull}>{copy.toFront}</span>
            <span className={styles.footShort}>{copy.back}</span>
          </button>
        ) : (
          <span className={styles.pageLinkMuted}>{copy.start}</span>
        )}
        <Link href={withBookLanguage("/frucht-buch?inhalt=1", language)} className={styles.pageLink}>
          {copy.contents}
        </Link>
        {meta.nextId ? (
          onNext ? (
            <button type="button" className={styles.pageBtn} onClick={onNext} aria-label={copy.nextPage}>
              <span className={styles.footFull}>{copy.nextPage}</span>
              <span className={styles.footShort}>{copy.next}</span>
            </button>
          ) : (
            <Link href={bookPageHref(meta.nextId, language)} className={styles.pageLink} aria-label={copy.nextPage}>
              <span className={styles.footFull}>{copy.nextPage}</span>
              <span className={styles.footShort}>{copy.next}</span>
            </Link>
          )
        ) : (
          <span className={styles.pageLinkMuted}>{copy.end}</span>
        )}
      </footer>
    </article>
  );
}
