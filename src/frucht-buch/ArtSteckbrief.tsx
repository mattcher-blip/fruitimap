"use client";

import Link from "next/link";
import type { MouseEvent } from "react";
import {
  GROWTH_FORM_LABELS,
  TASTE_LABELS,
  type SpeciesSteckbrief,
} from "@/lib/species";
import type { BookLeafMeta } from "@/lib/catalog/types";
import { formatCount } from "@/lib/catalog/scope";
import { DIMENSION_COLORS, resolveFruitColorBar } from "@/lib/fruit-colors";
import {
  MISSING_TRAIT_LABELS,
  missingTraits,
  resolveDataTier,
  resolveReviewStatus,
} from "@/lib/data-tiers";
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
};

const USE_LABELS: Record<string, string> = {
  human_food: "Nahrung",
  frisch: "frisch",
  saft: "Saft",
  marmelade: "Marmelade",
  kochen: "kochen",
};

function formatShelfLife(profile: SpeciesSteckbrief["profile"]): string {
  if (profile.shelf_life_days_min == null && profile.shelf_life_days_max == null) {
    return "—";
  }
  return `${profile.shelf_life_days_min ?? "?"}–${profile.shelf_life_days_max ?? "?"} Tage`;
}

function formatUses(uses: string[]): string {
  if (!uses.length) return "—";
  return uses.map((use) => USE_LABELS[use] ?? use.replaceAll("_", " ")).join(", ");
}

export function ArtSteckbrief({
  data,
  meta,
  interactive = true,
  onPrev,
  onNext,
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
  const preferredName =
    vernacular_names.find((n) => n.is_preferred && n.language_code === "de")?.name ??
    vernacular_names[0]?.name;

  const fruitColor = profile.colors.length
    ? resolveFruitColorBar(profile.colors)
    : "rgba(186, 214, 240, 0.42)";
  const usda = new Set(profile.usda_hardiness_zones);
  const hasPhoto = media.some(
    (item) => item.media_type === "image" || item.media_type === "illustration",
  );
  const dataTier = resolveDataTier(species.scientific_name, profile.data_tier);
  const reviewStatus = resolveReviewStatus(profile, profile.review_status);
  const gaps = missingTraits(profile, hasPhoto);
  const countries = regions
    .filter((r) => r.region?.region_type === "country")
    .map((r) => r.region?.name_de ?? r.region?.name)
    .filter(Boolean);

  const traits = [
    {
      key: "color",
      glyph: "Fa",
      label: "Farbe",
      value: profile.colors.join(", ") || "—",
      tone: DIMENSION_COLORS.color,
    },
    {
      key: "taste",
      glyph: "Ge",
      label: "Geschmack",
      value: profile.tastes.map((t) => TASTE_LABELS[t] ?? t).join(", ") || "—",
      tone: DIMENSION_COLORS.taste,
    },
    {
      key: "use",
      glyph: "Ve",
      label: "Verwendung",
      value: formatUses(profile.uses),
      tone: DIMENSION_COLORS.use,
    },
    {
      key: "growth",
      glyph: "Wu",
      label: "Wuchsform",
      value: profile.growth_forms.map((g) => GROWTH_FORM_LABELS[g]).join(", ") || "—",
      tone: DIMENSION_COLORS.growth_form,
    },
    {
      key: "shelf",
      glyph: "Ha",
      label: "Haltbarkeit",
      value: formatShelfLife(profile),
      tone: DIMENSION_COLORS.shelf_life,
    },
  ];

  return (
    <article className={styles.leaf}>
      <span
        className={styles.edgeTab}
        style={{ background: fruitColor }}
        title={profile.colors[0] ?? "Farbe offen"}
        aria-hidden
      />

      <header className={styles.leafHead}>
        <div className={styles.headTop}>
          {sample ? (
            <p className={styles.sampleBadge}>Musterseite</p>
          ) : (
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
          )}
        </div>
        <p className={styles.kicker}>
          {family.scientific_name}
          {family.name_de ? ` · ${family.name_de}` : ""} · {genus.scientific_name}
        </p>
        {preferredName && <p className={styles.vernacular}>{preferredName}</p>}
        <h1 className={styles.title}>{species.scientific_name}</h1>
        {species.authorship && <p className={styles.author}>{species.authorship}</p>}
      </header>

      {interactive && (
        <BookLeafActions
          speciesId={species.id}
          scientificName={species.scientific_name}
        />
      )}

      {!sample && (
        <>
          <p className={styles.dataStatus} role="status">
            {dataTier === 1 ? "Tier 1 · Top-Art" : "Tier 2 · Katalogart"}
            {reviewStatus === "needs_review" ? " · Review nötig" : " · Merkmale geprüft"}
            {gaps.length > 0
              ? ` · ${gaps.map((gap) => MISSING_TRAIT_LABELS[gap]).join(" · ")}`
              : ""}
          </p>
          {(!profile.colors.length || !hasPhoto) && (
            <p className={styles.missingNote}>
              {!profile.colors.length
                ? "Für diese Art ist noch kein Farb-Eintrag hinterlegt. "
                : ""}
              {!hasPhoto ? "Für diese Art ist noch kein Foto-Eintrag hinterlegt." : ""}
            </p>
          )}
        </>
      )}

      {sample && !hasPhoto && (
        <p className={styles.missingNote}>
          Foto-Slot bereit · botanischer Fallback, bis ein lizenzierter Eintrag vorliegt.
        </p>
      )}

      <FruitPlate media={media} scientificName={species.scientific_name} />

      <div className={styles.atlasRow}>
        <DistributionMiniMap
          regions={regions}
          distribution={sample?.origin ?? profile.distribution}
        />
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
            {profile.usda_hardiness_zones.length
              ? `Zone ${profile.usda_hardiness_zones.join(", ")}`
              : "Keine Zonen hinterlegt"}
          </p>
        </div>
      </div>

      <ul className={styles.traitRow}>
        {traits.map((trait) => (
          <li key={trait.key} className={styles.trait}>
            <span className={styles.traitGlyph} style={{ background: trait.tone }}>
              {trait.glyph}
            </span>
            <span className={styles.traitLabel}>{trait.label}</span>
            <span className={styles.traitValue}>{trait.value}</span>
          </li>
        ))}
      </ul>

      <section className={styles.prose}>
        <h2 className={styles.proseTitle}>Steckbrief</h2>
        {sample && (
          <>
            <p className={styles.proseText}>
              <strong>Herkunft. </strong>
              {sample.origin}
            </p>
            <p className={styles.proseText}>
              <strong>Verkostung. </strong>
              {sample.tastingNote}
            </p>
          </>
        )}
        <p className={styles.proseText}>
          {species.description?.trim() ||
            profile.unique_feature?.trim() ||
            "Für diese Art liegt noch keine ausführliche Beschreibung vor."}
        </p>
        {profile.where_to_find && (
          <p className={styles.proseText}>
            <strong>Wo zu finden. </strong>
            {profile.where_to_find}
          </p>
        )}
        {countries.length > 0 && (
          <p className={styles.proseText}>
            <strong>Länder. </strong>
            {countries.slice(0, 18).join(", ")}
            {countries.length > 18 ? " …" : ""}
          </p>
        )}
        {(vernacular_names.length > 0 || synonyms.length > 0) && (
          <p className={styles.proseText}>
            {vernacular_names.length > 0 && (
              <>
                <strong>Namen. </strong>
                {vernacular_names.map((n) => n.name).join(", ")}
                {synonyms.length > 0 ? " · " : ""}
              </>
            )}
            {synonyms.length > 0 && (
              <>
                <strong>Synonyme. </strong>
                {synonyms.map((s) => s.synonym_name).join(", ")}
              </>
            )}
          </p>
        )}
        {profile.storage_notes && (
          <p className={styles.proseText}>{profile.storage_notes}</p>
        )}
      </section>

      {interactive && (
        <SpeciesNotes
          speciesId={species.id}
          scientificName={species.scientific_name}
        />
      )}

      <details className={styles.fold}>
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

      <details className={styles.fold}>
        <summary>Erweiterte Merkmale</summary>
        <div className={styles.foldGrid}>
          <p>
            <strong>Größe. </strong>
            {profile.size_label ||
              (profile.fruit_size_cm_min != null
                ? `${profile.fruit_size_cm_min}–${profile.fruit_size_cm_max ?? "?"} cm`
                : "—")}
          </p>
          <p>
            <strong>Samen. </strong>
            {profile.seed_count_notes ||
              (profile.seed_count_min != null || profile.seed_count_max != null
                ? `${profile.seed_count_min ?? "?"}–${profile.seed_count_max ?? "?"}`
                : "—")}
          </p>
          <p>
            <strong>Teile. </strong>
            {profile.used_parts.join(", ") || "—"}
          </p>
          {related.length > 0 && (
            <p>
              <strong>Verwandte. </strong>
              {related.map((item, index) => (
                <span key={item.id}>
                  {index > 0 ? ", " : ""}
                  <Link
                    href={`/frucht-buch/${item.id}`}
                    onClick={(event) => jumpRelated(event, item.id)}
                  >
                    {item.scientific_name}
                  </Link>
                </span>
              ))}
            </p>
          )}
        </div>
      </details>

      <footer className={styles.leafFoot}>
        {meta.prevId ? (
          onPrev ? (
            <button type="button" className={styles.pageBtn} onClick={onPrev}>
              Vorige Seite
            </button>
          ) : (
            <Link href={`/frucht-buch/${meta.prevId}`} className={styles.pageLink}>
              Vorige Seite
            </Link>
          )
        ) : (
          <span className={styles.pageLinkMuted}>Anfang</span>
        )}
        <Link href="/frucht-buch?inhalt=1" className={styles.pageLink}>
          Inhalt
        </Link>
        {meta.nextId ? (
          onNext ? (
            <button type="button" className={styles.pageBtn} onClick={onNext}>
              Nächste Seite
            </button>
          ) : (
            <Link href={`/frucht-buch/${meta.nextId}`} className={styles.pageLink}>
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
