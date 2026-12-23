"use client";

import Link from "next/link";
import {
  DIMENSION_COLORS,
  resolveFruitColorBar,
  valueColorFor,
} from "@/lib/fruit-colors";
import {
  GROWTH_FORM_LABELS,
  RARITY_LABELS,
  TASTE_LABELS,
  getSteckbriefById,
  type SpeciesSteckbrief,
} from "@/lib/species";
import type { FruitSpot } from "@/lib/spots";
import { WishlistEditor } from "@/components/WishlistEditor";
import { pickVernacularName } from "@/lib/book-sort";
import { useAppLocale } from "@/lib/use-app-locale";
import styles from "./SpotDetailModal.module.css";

type SpotDetailModalProps = {
  spot: FruitSpot | null;
  onClose: () => void;
  onShowOnMap?: (id: string) => void;
};

type Chip = { label: string; color: string; text: string };

function preferredLocalizedName(
  steckbrief: SpeciesSteckbrief | undefined,
  fallback: string,
  language: string,
) {
  const picked = pickVernacularName(steckbrief?.vernacular_names ?? [], language);
  return picked || fallback;
}

function formatSize(profile: SpeciesSteckbrief["profile"]): string | null {
  if (profile.size_label) return profile.size_label;
  const { fruit_size_cm_min: min, fruit_size_cm_max: max } = profile;
  if (min != null && max != null) return `${min}–${max} cm`;
  if (min != null) return `ab ${min} cm`;
  if (max != null) return `bis ${max} cm`;
  return null;
}

function formatShelf(profile: SpeciesSteckbrief["profile"]): string | null {
  const { shelf_life_days_min: min, shelf_life_days_max: max } = profile;
  if (min != null && max != null) return `${min}–${max} Tage`;
  if (min != null) return `ab ${min} Tage`;
  if (max != null) return `bis ${max} Tage`;
  return null;
}

function formatSeeds(profile: SpeciesSteckbrief["profile"]): string | null {
  if (profile.seed_count_notes) return profile.seed_count_notes;
  const { seed_count_min: min, seed_count_max: max } = profile;
  if (min != null && max != null) return `${min}–${max}`;
  if (min != null) return `ab ${min}`;
  if (max != null) return `bis ${max}`;
  return null;
}

function seedTypeLabel(type: NonNullable<SpeciesSteckbrief["profile"]["seed_type"]>) {
  switch (type) {
    case "recalcitrant":
      return "rekalzitrant";
    case "orthodox":
      return "lagerbar (orthodox)";
    case "intermediate":
      return "intermediär";
    default:
      return type;
  }
}

function buildTraitChips(steckbrief: SpeciesSteckbrief): Chip[] {
  const p = steckbrief.profile;
  const chips: Chip[] = [];

  for (const c of p.colors) {
    chips.push({
      label: "Farbe",
      text: c,
      color: resolveFruitColorBar([c]),
    });
  }
  for (const t of p.tastes) {
    chips.push({
      label: "Geschmack",
      text: TASTE_LABELS[t] ?? t,
      color: valueColorFor(t, DIMENSION_COLORS.taste),
    });
  }
  if (p.usda_hardiness_zones.length) {
    chips.push({
      label: "USDA-Zone",
      text: p.usda_hardiness_zones.map((z) => `Zone ${z}`).join(", "),
      color: DIMENSION_COLORS.usda_zones,
    });
  }
  for (const u of p.uses) {
    chips.push({
      label: "Verwendung",
      text: u,
      color: DIMENSION_COLORS.use,
    });
  }
  for (const g of p.growth_forms) {
    chips.push({
      label: "Wuchsform",
      text: GROWTH_FORM_LABELS[g] ?? g,
      color: valueColorFor(g, DIMENSION_COLORS.growth_form),
    });
  }
  const size = formatSize(p);
  if (size) {
    chips.push({ label: "Größe", text: size, color: DIMENSION_COLORS.size });
  }
  if (p.rarity) {
    chips.push({
      label: "Häufigkeit",
      text: RARITY_LABELS[p.rarity] ?? p.rarity,
      color: valueColorFor(p.rarity, DIMENSION_COLORS.rarity),
    });
  }
  const shelf = formatShelf(p);
  if (shelf) {
    chips.push({
      label: "Haltbarkeit",
      text: shelf,
      color: DIMENSION_COLORS.shelf_life,
    });
  }
  const continents = steckbrief.regions
    .filter((r) => r.region?.region_type === "continent")
    .map((r) => r.region?.name_de ?? r.region?.name)
    .filter(Boolean) as string[];
  const countries = steckbrief.regions
    .filter((r) => r.region?.region_type === "country")
    .map((r) => r.region?.name_de ?? r.region?.name)
    .filter(Boolean) as string[];
  if (continents.length || countries.length || p.distribution) {
    chips.push({
      label: "Verbreitung",
      text:
        [continents.join(", "), countries.join(", "), p.distribution]
          .filter(Boolean)
          .join(" · ") || "—",
      color: DIMENSION_COLORS.continent,
    });
  }
  const seeds = formatSeeds(p);
  if (seeds) {
    chips.push({
      label: "Samenanzahl",
      text: seeds,
      color: DIMENSION_COLORS.seed_count,
    });
  }

  return chips;
}

export function SpotDetailModal({
  spot,
  onClose,
  onShowOnMap,
}: SpotDetailModalProps) {
  const language = useAppLocale();
  if (!spot) return null;

  const steckbrief = spot.speciesId
    ? getSteckbriefById(spot.speciesId)
    : undefined;
  const genus = steckbrief?.genus.scientific_name;
  const speciesId = spot.speciesId;
  const commonName = preferredLocalizedName(steckbrief, spot.label, language);
  const botanical =
    steckbrief?.species.scientific_name ?? spot.speciesName ?? "—";
  const barColor = resolveFruitColorBar(steckbrief?.profile.colors);
  const tastes =
    steckbrief?.profile.tastes
      .map((t) => TASTE_LABELS[t] ?? t)
      .join(", ") || null;
  const texture = steckbrief?.profile.storage_notes ?? null;
  const unique = steckbrief?.profile.unique_feature ?? null;
  const chips = steckbrief ? buildTraitChips(steckbrief) : [];
  const profile = steckbrief?.profile;
  const hasCollector =
    profile &&
    (profile.years_to_fruit != null ||
      profile.self_fertile != null ||
      profile.seed_type != null ||
      profile.germination_days_min != null ||
      profile.germination_rate_pct != null ||
      profile.fruiting_season);

  const kladoHref = speciesId
    ? genus
      ? `/kladogramm?genus=${encodeURIComponent(genus)}&species=${encodeURIComponent(speciesId)}`
      : `/kladogramm?species=${encodeURIComponent(speciesId)}`
    : "/kladogramm";
  const recipeHref = speciesId
    ? `/rezepte?species=${encodeURIComponent(speciesId)}`
    : "/rezepte";
  const pairHref = speciesId
    ? `/frucht-pairing?species=${encodeURIComponent(speciesId)}`
    : "/frucht-pairing";
  const bookHref = speciesId ? `/frucht-buch/${speciesId}` : "/frucht-buch";

  return (
    <div
      className={styles.scrim}
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className={styles.modal}
        role="dialog"
        aria-modal="true"
        aria-label={commonName}
        style={{ ["--fruit-bar" as string]: barColor }}
      >
        <div className={styles.colorBar} aria-hidden />

        <header className={styles.header}>
          <div className={styles.headerText}>
            <h3 className={styles.title}>{commonName}</h3>
            <p className={styles.botanical}>{botanical}</p>
          </div>
          <button
            type="button"
            className={styles.close}
            onClick={onClose}
            aria-label="Detail schließen"
          >
            ×
          </button>
        </header>

        <div className={styles.body}>
          <section className={styles.heroTraits} aria-label="Geschmack & Besonderheit">
            {tastes ? (
              <p>
                <span className={styles.heroLabel}>Geschmack</span>
                {tastes}
              </p>
            ) : null}
            {texture ? (
              <p>
                <span className={styles.heroLabel}>Textur / Lager</span>
                {texture}
              </p>
            ) : null}
            {unique ? (
              <p>
                <span className={styles.heroLabel}>Alleinstellung</span>
                {unique}
              </p>
            ) : null}
            {!tastes && !texture && !unique ? (
              <p className={styles.muted}>
                {spot.notes || "Noch keine Geschmacksnotiz hinterlegt."}
              </p>
            ) : null}
          </section>

          {chips.length > 0 ? (
            <section className={styles.traits} aria-label="Merkmale">
              <h4 className={styles.sectionTitle}>Merkmale</h4>
              <ul className={styles.chipList}>
                {chips.map((chip, index) => (
                  <li key={`${chip.label}-${chip.text}-${index}`} className={styles.chip}>
                    <span
                      className={styles.chipDot}
                      style={{ background: chip.color }}
                      aria-hidden
                    />
                    <span className={styles.chipMeta}>
                      <span className={styles.chipDim}>{chip.label}</span>
                      <span className={styles.chipText}>{chip.text}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {hasCollector && profile ? (
            <section className={styles.collector} aria-label="Sammler & Kultur">
              <h4 className={styles.sectionTitle}>Sammler & Kultur</h4>
              <dl className={styles.collectorGrid}>
                {profile.years_to_fruit != null ? (
                  <>
                    <dt>Jahre bis erste Frucht</dt>
                    <dd>{profile.years_to_fruit}</dd>
                  </>
                ) : null}
                {profile.self_fertile != null ? (
                  <>
                    <dt>Selbstfruchtbarkeit</dt>
                    <dd>{profile.self_fertile ? "ja" : "nein / Befruchter nötig"}</dd>
                  </>
                ) : null}
                {profile.seed_type ? (
                  <>
                    <dt>Samen-Typ</dt>
                    <dd>{seedTypeLabel(profile.seed_type)}</dd>
                  </>
                ) : null}
                {profile.germination_days_min != null ||
                profile.germination_days_max != null ? (
                  <>
                    <dt>Keimdauer</dt>
                    <dd>
                      {profile.germination_days_min != null &&
                      profile.germination_days_max != null
                        ? `${profile.germination_days_min}–${profile.germination_days_max} Tage`
                        : `${profile.germination_days_min ?? profile.germination_days_max} Tage`}
                    </dd>
                  </>
                ) : null}
                {profile.germination_rate_pct != null ? (
                  <>
                    <dt>Keimquote</dt>
                    <dd>ca. {profile.germination_rate_pct} %</dd>
                  </>
                ) : null}
                {profile.fruiting_season ? (
                  <>
                    <dt>Fruchtzeit</dt>
                    <dd>{profile.fruiting_season}</dd>
                  </>
                ) : null}
              </dl>
            </section>
          ) : null}

          <p className={styles.spotMeta}>
            {spot.coords.lat.toFixed(3)}, {spot.coords.lng.toFixed(3)}
            {spot.country ? ` · ${spot.country}` : ""}
            {" · "}
            {spot.observedAt}
          </p>

          {onShowOnMap ? (
            <button
              type="button"
              className={styles.primary}
              onClick={() => onShowOnMap(spot.id)}
            >
              Auf der Karte zeigen
            </button>
          ) : null}

          {speciesId ? (
            <Link href={bookHref} className={styles.bookLink}>
              Steckbrief öffnen
            </Link>
          ) : null}

          {speciesId ? <WishlistEditor speciesId={speciesId} /> : null}
        </div>

        <footer className={styles.secondary}>
          <details className={styles.secondaryDetails}>
            <summary>Weiterführend</summary>
            <nav className={styles.secondaryNav} aria-label="Sekundäre Module">
              <Link href={recipeHref}>Rezept</Link>
              <Link href={kladoHref}>Klado</Link>
              <Link href={pairHref}>Pairing</Link>
            </nav>
          </details>
        </footer>
      </div>
    </div>
  );
}
