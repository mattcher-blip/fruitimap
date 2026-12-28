"use client";

import Link from "next/link";
import type { MouseEvent, ReactNode } from "react";
import {
  GROWTH_FORM_LABELS,
  RARITY_LABELS,
  TASTE_LABELS,
  type SpeciesSteckbrief,
} from "@/lib/species";
import type { BookLeafMeta } from "@/lib/catalog/types";
import { formatCount } from "@/lib/catalog/scope";
import { resolveBookPaint } from "@/lib/book-colors";
import type { BookSortMode } from "@/lib/book-sort";
import type { FilterValues } from "@/lib/filters";
import {
  MISSING_TRAIT_LABELS,
  missingTraits,
  resolveDataTier,
  resolveReviewStatus,
} from "@/lib/data-tiers";
import { pickFruitPlate } from "@/lib/fruit-media";
import { pickVernacularName, vernacularNamesForFallback } from "@/lib/book-sort";
import { bookPageHref, withBookLanguage } from "@/lib/book-pages";
import { recipesForSpecies } from "@/lib/recipes";
import { getSamplePage } from "@/lib/sample-pages";
import { BookLeafActions } from "./BookLeafActions";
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

const USE_LABELS: Record<string, string> = {
  human_food: "Nahrung",
  frisch: "frisch",
  saft: "Saft",
  marmelade: "Marmelade",
  kochen: "kochen",
  trocknen: "trocknen",
  Most: "Most",
};

const SEED_TYPE_LABELS: Record<string, string> = {
  recalcitrant: "rekalzitrant",
  orthodox: "orthodox",
  intermediate: "intermediär",
};

const PART_LABELS: Record<string, string> = {
  fruit: "Frucht",
  seed: "Samen",
  seeds: "Samen",
  leaf: "Blatt",
  leaves: "Blätter",
  flower: "Blüte",
  flowers: "Blüten",
  root: "Wurzel",
  bark: "Rinde",
  sap: "Saft",
  latex: "Milchsaft",
};

const WARNING_PATTERN =
  /giftig|toxisch|allergen|unverträglich|nicht roh|nicht verzehren|cyanid|blausäure|warnhinweis|vorsicht|reizend|toxic|poison|cyanide|do not eat|should not be eaten|should not be consumed|not to consume|not edible|caution|warning|tóxic|tòxic|veneno|venen|no comer|precaución|toxique|vénéne|ne pas (?:consommer|manger)|tossic|velen|non mangiare|有毒|猛毒|毒性|青酸|食べない|(?<!無)毒|注意/i;

function filledText(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

function formatUses(uses: string[]): string | null {
  if (!uses.length) return null;
  return uses.map((use) => USE_LABELS[use] ?? use.replaceAll("_", " ")).join(", ");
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

function formatShelfLife(profile: SpeciesSteckbrief["profile"]): string | null {
  return formatRange(profile.shelf_life_days_min, profile.shelf_life_days_max, "Tage");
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

export function ArtSteckbrief({
  data,
  meta,
  interactive = true,
  onPrev,
  onNext,
  sort = "curated",
  filters,
  language = "de",
}: ArtSteckbriefProps) {
  const readerNav = useBookReaderNav();
  const { species, family, genus, profile, vernacular_names, synonyms, regions, related, media } =
    data;

  function jumpRelated(event: MouseEvent<HTMLAnchorElement>, speciesId: string) {
    if (!readerNav || !interactive) return;
    event.preventDefault();
    readerNav.jumpToSpecies(speciesId);
  }

  const sample = getSamplePage(species.scientific_name);
  const preferredName = pickVernacularName(vernacular_names, language) || undefined;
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
    .map((r) => r.region?.name_de ?? r.region?.name)
    .filter(Boolean);

  const tasteLabels = profile.tastes.map((taste) => TASTE_LABELS[taste] ?? taste);
  const tastingNote = filledText(sample?.tastingNote);
  const uniqueFeature = filledText(profile.unique_feature);
  const storageNotes = filledText(profile.storage_notes);
  const bestUse = filledText(profile.best_use);
  const prepTip = filledText(profile.prep_tip);
  const flavorNotes = filledText(profile.flavor_notes);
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
    formatRange(profile.seed_count_min, profile.seed_count_max, "Samen");
  const usesLabel = formatUses(profile.uses);
  const usedParts = profile.used_parts.length
    ? profile.used_parts.map((part) => PART_LABELS[part] ?? part).join(", ")
    : null;
  const shelfLife = formatShelfLife(profile);
  const warnings = warningTexts(data, sample?.tastingNote);
  const recipes = recipesForSpecies(species.id);
  const plantHeight = formatRange(profile.plant_height_m_min, profile.plant_height_m_max, "m");
  const growthLabel = profile.growth_forms.length
    ? profile.growth_forms.map((form) => GROWTH_FORM_LABELS[form]).join(", ")
    : null;
  const germination = formatRange(
    profile.germination_days_min,
    profile.germination_days_max,
    "Tage",
  );

  const showTaste = Boolean(
    tasteLabels.length || tastingNote || uniqueFeature || flavorNotes || bestUse || prepTip,
  );
  const mediaSources = media
    .map((item) =>
      [item.source_name ?? item.source, item.attribution, item.license]
        .filter(Boolean)
        .join(" · "),
    )
    .filter(Boolean);
  const showFruit = Boolean(
    profile.colors.length || fruitSizeDetail || seedInfo || shelfLife,
  );
  const showUse = Boolean(usesLabel || usedParts || shelfLife || storageNotes || warnings.length);
  const showKitchen = Boolean(pairingsNotes || related.length || recipes.length);
  const showHarvest = Boolean(
    profile.years_to_fruit != null ||
      profile.self_fertile != null ||
      pollinationNotes ||
      filledText(profile.fruiting_season) ||
      profile.seed_type ||
      germination,
  );
  const showCare = true;
  const showBotany = Boolean(
    synonyms.length ||
      displayNames.length ||
      description ||
      sampleDescription ||
      family.scientific_name ||
      genus.scientific_name,
  );

  return (
    <article key={species.id} className={styles.leaf}>
      <span
        className={styles.edgeTab}
        style={{
          background: fruitColor,
          boxShadow: `-8px 0 18px color-mix(in srgb, ${fruitColor} 45%, transparent)`,
        }}
        title={profile.colors[0] ?? "Farbe offen"}
        aria-hidden
      />

      <header className={styles.leafHead}>
        <div className={styles.headTop}>
          <p className={styles.pageKicker}>
            {meta.pageNumber > 0 ? (
              <>
                Seite {formatCount(meta.pageNumber)}
                <span> / {formatCount(meta.pageCount)}</span>
              </>
            ) : (
              <>
                Außerhalb des Filters
                <span> · {formatCount(meta.pageCount)} Treffer</span>
              </>
            )}
          </p>
        </div>
        <p className={styles.kicker}>
          {family.scientific_name}
          {family.name_de ? ` · ${family.name_de}` : ""} · {genus.scientific_name}
        </p>
        <p
          className={styles.dimensionBadge}
          style={{
            background: bookPaint.fill,
            color: bookPaint.ink,
            borderColor: bookPaint.border,
          }}
        >
          {bookPaint.dimension === "family"
            ? family.scientific_name
            : bookPaint.dimension === "usda"
              ? profile.usda_hardiness_zones.length
                ? `USDA ${profile.usda_hardiness_zones.join(", ")}`
                : "USDA offen"
              : bookPaint.dimension === "flavor"
                ? profile.tastes.length
                  ? profile.tastes.join(", ")
                  : "Geschmack offen"
                : sort === "vernacular"
                  ? preferredName || species.scientific_name
                  : species.scientific_name}
        </p>
        {preferredName && <p className={styles.vernacular}>{preferredName}</p>}
        <h1 className={styles.title}>{species.scientific_name}</h1>
        {species.authorship && <p className={styles.author}>{species.authorship}</p>}
      </header>

      {!sample && (
        <>
          <p className={styles.dataStatus} role="status">
            {dataTier === 1 ? "Tier 1 · Top-Art" : "Tier 2 · Katalogart"}
            {reviewStatus === "needs_review" ? " · Review nötig" : " · Merkmale geprüft"}
            {gaps.length > 0
              ? ` · ${gaps.map((gap) => MISSING_TRAIT_LABELS[gap]).join(" · ")}`
              : ""}
          </p>
        </>
      )}

      <FruitPlate
        media={media}
        scientificName={species.scientific_name}
        family={family.scientific_name}
        genus={genus.scientific_name}
      />

      {showTaste && (
        <LeafSection title="Geschmack & Aroma">
          {tasteLabels.length > 0 && (
            <Fact label="Süße / Säure / Aroma" value={tasteLabels.join(", ")} />
          )}
          <Fact label="Verkostung / Textur" value={tastingNote} />
          <Fact label="Geschmacksnotiz" value={flavorNotes} />
          <Fact label="Beste Verwendung" value={bestUse} />
          <Fact label="Zubereitung" value={prepTip} />
          <Fact label="Besonderheit" value={uniqueFeature} />
        </LeafSection>
      )}

      {showFruit && (
        <LeafSection title="Die Frucht selbst">
          {profile.colors.length > 0 && (
            <Fact label="Schale / Farbe" value={profile.colors.join(", ")} />
          )}
          <Fact label="Kerne / Samen" value={seedInfo} />
          <Fact label="Größe / Maßstab" value={fruitSizeDetail} />
          <Fact label="Haltbarkeit" value={shelfLife} />
        </LeafSection>
      )}

      {showUse && (
        <LeafSection title="Verwendung">
          <Fact label="Küche" value={usesLabel} />
          <Fact label="Genutzte Teile" value={usedParts} />
          <Fact label="Haltbarkeit" value={shelfLife} />
          <Fact label="Lagerung" value={storageNotes} />
          {warnings.map((warning) => (
            <p key={warning} className={styles.warningNote}>
              <strong>Hinweis. </strong>
              {warning}
            </p>
          ))}
        </LeafSection>
      )}

      {showKitchen && (
        <LeafSection title="Kochecke / Culinary Pairings & Aroma-Brücken">
          <Fact label="Pairings" value={pairingsNotes} />
          {related.map((item) => (
            <p key={item.id} className={styles.proseText}>
              <Link
                href={bookPageHref(item.id, language)}
                onClick={(event) => jumpRelated(event, item.id)}
              >
                {item.scientific_name}
              </Link>
              {" — "}
              verwandte Art; gemeinsame botanische Nähe trägt oft ähnliche Aromen
              und Küchenwege.
            </p>
          ))}
          {recipes.map((recipe) => (
            <p key={recipe.id} className={styles.proseText}>
              <strong>{recipe.title}. </strong>
              {recipe.summary}
            </p>
          ))}
          <p className={styles.proseText}>
            Kräuter bleiben ein knapper Küchenhinweis und bekommen keine eigenen
            Artenseiten.{" "}
            <Link href={`/frucht-pairing?species=${encodeURIComponent(species.id)}`}>
              Pairing öffnen
            </Link>
            {" · "}
            <Link href={`/rezepte?species=${encodeURIComponent(species.id)}`}>
              Rezepte
            </Link>
          </p>
        </LeafSection>
      )}

      {showHarvest && (
        <LeafSection title="Der Weg zur eigenen Ernte">
          {profile.years_to_fruit != null && (
            <Fact
              label="Jahre bis zur ersten Frucht"
              value={`${profile.years_to_fruit} Jahre`}
            />
          )}
          {profile.self_fertile != null && (
            <Fact
              label="Bestäubung"
              value={
                profile.self_fertile
                  ? "selbstfruchtbar"
                  : "nicht selbstfruchtbar · Befruchter nötig"
              }
            />
          )}
          <Fact label="Bestäubungshinweis" value={pollinationNotes} />
          <Fact label="Fruchtzeit" value={filledText(profile.fruiting_season)} />
          {profile.seed_type && (
            <Fact
              label="Samen / Vermehrung"
              value={SEED_TYPE_LABELS[profile.seed_type] ?? profile.seed_type}
            />
          )}
          <Fact label="Keimdauer" value={germination} />
        </LeafSection>
      )}

      {showCare && (
        <LeafSection title="Baum, Pflege & Haltung">
          <Fact label="Pflege" value={careNotes} />
          <Fact label="Wuchsform" value={growthLabel} />
          <Fact label="Höhe" value={plantHeight} />
          {profile.usda_hardiness_zones.length > 0 && (
            <div className={styles.usdaBlock}>
              <p className={styles.miniLabel}>USDA-Klimazonen</p>
              <div className={styles.usdaScale} role="img" aria-label="USDA-Zonen 1 bis 13">
                {Array.from({ length: 13 }, (_, i) => {
                  const zone = i + 1;
                  const on = usda.has(zone);
                  return (
                    <span
                      key={zone}
                      className={on ? `${styles.usdaCell} ${styles.usdaOn}` : styles.usdaCell}
                      title={`Zone ${zone}`}
                    >
                      {zone}
                    </span>
                  );
                })}
              </div>
              <p className={styles.usdaMeta}>
                Zone {profile.usda_hardiness_zones.join(", ")}
              </p>
            </div>
          )}
          <DistributionMiniMap regions={regions} distribution={distribution} />
          <Fact label="Verbreitung" value={distribution} />
          <Fact label="Wo zu finden" value={whereToFind} />
          {countries.length > 0 && (
            <details key={`${species.id}-countries`} className={styles.fold}>
              <summary>Länder / Regionen · {countries.length}</summary>
              <p className={styles.foldList}>{countries.join(", ")}</p>
            </details>
          )}
          {profile.seed_type && (
            <Fact
              label="Vermehrung"
              value={[
                SEED_TYPE_LABELS[profile.seed_type] ?? profile.seed_type,
                germination ? `Keimdauer ${germination}` : null,
                profile.germination_rate_pct != null
                  ? `Keimquote ca. ${profile.germination_rate_pct} %`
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
        />
      )}

      <details key={`${species.id}-more`} className={styles.fold}>
        <summary>Weitere Wege · Rezept, Kladogramm, Pairing</summary>
        <div className={styles.foldBody}>
          <Link href={`/rezepte?species=${encodeURIComponent(species.id)}`}>Rezepte</Link>
          <Link href={`/kladogramm?genus=${encodeURIComponent(genus.scientific_name)}`}>
            Kladogramm
          </Link>
          <Link href={`/frucht-pairing?species=${encodeURIComponent(species.id)}`}>
            Pairing
          </Link>
          <Link href="/frucht-buch/notizblock">Notizblock</Link>
          <Link href="/frucht-buch/wunschliste">Wunschliste</Link>
        </div>
      </details>

      {showBotany && (
        <details key={`${species.id}-botany`} className={styles.fold}>
          <summary>Botanik & Taxonomie</summary>
          <div className={styles.foldGrid}>
            <Fact label="Familie" value={family.scientific_name} />
            <Fact
              label="Gattung"
              value={
                genus.name_de
                  ? `${genus.scientific_name} · ${genus.name_de}`
                  : genus.scientific_name
              }
            />
            <Fact label="Art" value={species.scientific_name} />
            {species.authorship && <Fact label="Autoren" value={species.authorship} />}
            {species.rank && <Fact label="Rang" value={species.rank} />}
            {displayNames.length > 0 && (
              <Fact
                label="Namen"
                value={displayNames.map((name) => name.name).join(", ")}
              />
            )}
            {synonyms.length > 0 && (
              <details key={`${species.id}-synonyms`} className={styles.fold}>
                <summary>Synonyme · {synonyms.length}</summary>
                <p className={styles.foldList}>
                  {synonyms.map((synonym) => synonym.synonym_name).join(", ")}
                </p>
              </details>
            )}
            {(description || sampleDescription) && (
              <Fact label="Beschreibung" value={description ?? sampleDescription} />
            )}
            {profile.rarity && (
              <Fact
                label="Seltenheit"
                value={RARITY_LABELS[profile.rarity] ?? profile.rarity}
              />
            )}
            {mediaSources.length > 0 && (
              <Fact label="Quellen" value={mediaSources.join(" · ")} />
            )}
          </div>
        </details>
      )}

      {interactive && (
        <BookLeafActions
          speciesId={species.id}
          scientificName={species.scientific_name}
        />
      )}

      <footer className={styles.leafFoot}>
        {meta.prevId ? (
          onPrev ? (
            <button type="button" className={styles.pageBtn} onClick={onPrev}>
              Vorige Seite
            </button>
          ) : (
            <Link href={bookPageHref(meta.prevId, language)} className={styles.pageLink}>
              Vorige Seite
            </Link>
          )
        ) : (
          onPrev ? (
            <button type="button" className={styles.pageBtn} onClick={onPrev}>
              Zum Vorspann
            </button>
          ) : (
            <span className={styles.pageLinkMuted}>Anfang</span>
          )
        )}
        <Link href={withBookLanguage("/frucht-buch?inhalt=1", language)} className={styles.pageLink}>
          Inhalt
        </Link>
        {meta.nextId ? (
          onNext ? (
            <button type="button" className={styles.pageBtn} onClick={onNext}>
              Nächste Seite
            </button>
          ) : (
            <Link href={bookPageHref(meta.nextId, language)} className={styles.pageLink}>
              Nächste Seite
            </Link>
          )
        ) : (
          <span className={styles.pageLinkMuted}>Ende</span>
        )}
      </footer>
    </article>
  );
}
