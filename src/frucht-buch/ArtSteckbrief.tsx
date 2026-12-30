"use client";

import Link from "next/link";
import type { MouseEvent, ReactNode } from "react";
import { type SpeciesSteckbrief } from "@/lib/species";
import type { BookLeafMeta } from "@/lib/catalog/types";
import { bookCopy } from "@/lib/book-copy";
import {
  parseBookLanguage,
  pickVernacularName,
  type BookSortMode,
} from "@/lib/book-sort";
import type { FilterValues } from "@/lib/filters";
import { resolveReviewStatus } from "@/lib/data-tiers";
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

type SectionSignetName =
  | "taste"
  | "fruit"
  | "use"
  | "kitchen"
  | "harvest"
  | "care"
  | "map"
  | "notes"
  | "botany";

function SectionSignet({ name }: { name: SectionSignetName }) {
  const common = {
    className: styles.sectionSignet,
    viewBox: "0 0 24 24",
    width: 18,
    height: 18,
    "aria-hidden": true as const,
  };
  if (name === "taste") {
    return (
      <svg {...common}>
        <path
          d="M12 3.4c2.8 0 5.2 2.1 5.2 5.4 0 2.4-1.4 4.1-3.1 5.1L12 20.6l-2.1-6.7C8.2 12.9 6.8 11.2 6.8 8.8 6.8 5.5 9.2 3.4 12 3.4Z"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
        />
        <path d="M12 7.2v4.2" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      </svg>
    );
  }
  if (name === "fruit") {
    return (
      <svg {...common}>
        <circle cx="12" cy="13.2" r="6.2" fill="none" stroke="currentColor" strokeWidth="1.7" />
        <path d="M12 7.2c.2-2.2 1.6-3.6 3.6-4.1" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
        <path d="M12.2 4.2c1.5.2 2.8 1.2 3.4 2.6" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      </svg>
    );
  }
  if (name === "use") {
    return (
      <svg {...common}>
        <path d="M5 8.2h14v9.2H5z" fill="none" stroke="currentColor" strokeWidth="1.7" />
        <path d="M8.2 8.2V6.4h7.6v1.8" fill="none" stroke="currentColor" strokeWidth="1.7" />
        <path d="M5 11.4h14" fill="none" stroke="currentColor" strokeWidth="1.7" />
      </svg>
    );
  }
  if (name === "kitchen") {
    return (
      <svg {...common}>
        <path d="M4.4 11.2h15.2v6.4H4.4z" fill="none" stroke="currentColor" strokeWidth="1.7" />
        <path d="M8 11.2V7.6M12 11.2V6.4M16 11.2V7.6" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      </svg>
    );
  }
  if (name === "harvest") {
    return (
      <svg {...common}>
        <circle cx="12" cy="12" r="2.1" fill="currentColor" />
        <path
          d="M12 4.2v3.1M12 16.7v3.1M4.2 12h3.1M16.7 12h3.1M6.5 6.5l2.2 2.2M15.3 15.3l2.2 2.2M17.5 6.5l-2.2 2.2M8.7 15.3l-2.2 2.2"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
        />
      </svg>
    );
  }
  if (name === "care") {
    return (
      <svg {...common}>
        <path
          d="M12 20.4c0-6.2 3.4-9.4 7.4-10.6-1.1 5.4-4.2 8.4-7.4 10.6Z"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
        />
        <path
          d="M12 20.4c0-6.2-3.4-9.4-7.4-10.6 1.1 5.4 4.2 8.4 7.4 10.6Z"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
        />
        <path d="M12 20.4V9.6" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      </svg>
    );
  }
  if (name === "map") {
    return (
      <svg {...common}>
        <circle cx="12" cy="12" r="7.4" fill="none" stroke="currentColor" strokeWidth="1.7" />
        <path d="M4.8 12h14.4M12 4.6c2.2 2.3 3.3 4.7 3.3 7.4S14.2 17.1 12 19.4C9.8 17.1 8.7 14.7 8.7 12S9.8 6.9 12 4.6Z" fill="none" stroke="currentColor" strokeWidth="1.7" />
      </svg>
    );
  }
  if (name === "notes") {
    return (
      <svg {...common}>
        <path d="M6.2 4.6h8.4l3.2 3.2v11.6H6.2z" fill="none" stroke="currentColor" strokeWidth="1.7" />
        <path d="M14.4 4.8v3.2h3.2" fill="none" stroke="currentColor" strokeWidth="1.7" />
        <path d="M8.6 12h6.8M8.6 15.2h4.8" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <path d="M5.2 18.6 12 4.8l6.8 13.8" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
      <path d="M8.1 13.4h7.8" fill="none" stroke="currentColor" strokeWidth="1.7" />
    </svg>
  );
}

type GrowthSignet = "tree" | "shrub" | "climber" | "herb" | "fruit";
type UseSignet = "food" | "juice" | "cook" | "tea";

function usdaHint(zones: number[], unknownLabel: string): string {
  if (!zones.length) return unknownLabel;
  const min = Math.min(...zones);
  const max = Math.max(...zones);
  return min === max ? `USDA ${min}` : `USDA ${min}–${max}`;
}

function growthSignets(forms: string[]): GrowthSignet[] {
  const mapped: GrowthSignet[] = [];
  for (const form of forms) {
    if (form === "tree" || form === "shrub" || form === "climber") mapped.push(form);
    else if (form === "creeper" || form === "herb") mapped.push("herb");
  }
  return mapped.length ? [...new Set(mapped)] : ["fruit"];
}

function useSignets(uses: string[]): UseSignet[] {
  const found = new Set<UseSignet>();
  for (const raw of uses) {
    const use = raw.trim().toLowerCase();
    if (!use) continue;
    if (
      use.includes("saft") ||
      use.includes("juice") ||
      use.includes("most") ||
      use === "sap"
    ) {
      found.add("juice");
      continue;
    }
    if (
      use.includes("koch") ||
      use.includes("cook") ||
      use.includes("marmel") ||
      use.includes("kompott") ||
      use.includes("backen") ||
      use.includes("jam") ||
      use.includes("konfit")
    ) {
      found.add("cook");
      continue;
    }
    if (
      use.includes("tee") ||
      use.includes("tea") ||
      use.includes("trock") ||
      use.includes("dry") ||
      use.includes("dörr")
    ) {
      found.add("tea");
      continue;
    }
    if (
      use.includes("food") ||
      use.includes("nahrung") ||
      use.includes("frisch") ||
      use.includes("fresh") ||
      use.includes("essen") ||
      use === "human_food"
    ) {
      found.add("food");
      continue;
    }
    found.add("tea");
  }
  return found.size ? [...found] : ["tea"];
}

function GrowthGlyph({ kind }: { kind: GrowthSignet }) {
  const common = {
    viewBox: "0 0 24 24",
    width: 16,
    height: 16,
    "aria-hidden": true as const,
  };
  if (kind === "tree") {
    return (
      <svg {...common}>
        <path d="M12 3.4 7.2 11h2.3L6.4 16.2h11.2L14.5 11h2.3L12 3.4Z" fill="currentColor" />
        <path d="M11.1 16.2h1.8V21h-1.8z" fill="currentColor" />
      </svg>
    );
  }
  if (kind === "shrub") {
    return (
      <svg {...common}>
        <circle cx="8.2" cy="12.4" r="3.4" fill="currentColor" />
        <circle cx="15.6" cy="11.6" r="3.8" fill="currentColor" />
        <circle cx="12" cy="8.6" r="3.2" fill="currentColor" />
        <path d="M11.2 14.8h1.6V21h-1.6z" fill="currentColor" />
      </svg>
    );
  }
  if (kind === "climber") {
    return (
      <svg {...common}>
        <path
          d="M7 20c0-6 3.2-7.2 5-9.2S14 6.2 17.2 4.4"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
        <path d="M14.8 7.2c1.6.2 2.8 1.4 3 3" fill="none" stroke="currentColor" strokeWidth="1.6" />
      </svg>
    );
  }
  if (kind === "herb") {
    return (
      <svg {...common}>
        <path d="M12 20V9.2" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        <path d="M12 12.4c-3.4-.2-5.4-2.4-5.8-5.6 3.4.3 5.4 2.2 5.8 5.6Z" fill="currentColor" />
        <path d="M12 11.2c3.2-.4 5.3-2.4 5.8-5.4-3.3.4-5.3 2.2-5.8 5.4Z" fill="currentColor" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <circle cx="12" cy="13.4" r="5.4" fill="currentColor" />
      <path d="M12 8.2c.4-2 1.8-3.2 3.6-3.6" fill="none" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  );
}

function UseGlyph({ kind }: { kind: UseSignet }) {
  const common = {
    viewBox: "0 0 24 24",
    width: 16,
    height: 16,
    "aria-hidden": true as const,
  };
  if (kind === "food") {
    return (
      <svg {...common}>
        <path d="M7 4.4v6.2c0 1.4.8 2.4 2 2.8V20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
        <path d="M7 4.4v4.4M9.2 4.4v4.4" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
        <path d="M16.6 4.4c0 4.8-2 6.2-2 8.4V20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
      </svg>
    );
  }
  if (kind === "juice") {
    return (
      <svg {...common}>
        <path d="M8 4.6h8l-1.1 14.2H9.1L8 4.6Z" fill="none" stroke="currentColor" strokeWidth="1.7" />
        <path d="M9.2 10.2h5.6" fill="none" stroke="currentColor" strokeWidth="1.7" />
      </svg>
    );
  }
  if (kind === "cook") {
    return (
      <svg {...common}>
        <path d="M5.4 11.2h13.2v2.2c0 3.2-2.4 5.4-6.6 5.4s-6.6-2.2-6.6-5.4v-2.2Z" fill="none" stroke="currentColor" strokeWidth="1.7" />
        <path d="M8.2 8.4c.4-1.6 1.4-2.6 1.4-2.6M12 7.6c.4-1.6 1.4-2.6 1.4-2.6" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <path d="M6.4 9.2h9.2v5.2c0 2.2-1.8 3.8-4.6 3.8s-4.6-1.6-4.6-3.8V9.2Z" fill="none" stroke="currentColor" strokeWidth="1.7" />
      <path d="M15.6 10.4h2.2c1.2 0 2 1 2 2.2s-.8 2.2-2 2.2h-2.2" fill="none" stroke="currentColor" strokeWidth="1.7" />
    </svg>
  );
}

function TraitCluster({
  forms,
  zones,
  uses,
  copy,
}: {
  forms: string[];
  zones: number[];
  uses: string[];
  copy: ReturnType<typeof bookCopy>;
}) {
  const growth = growthSignets(forms);
  const usage = useSignets(uses);
  const growthLabel = growth
    .map((kind) =>
      kind === "fruit"
        ? copy.growthFruit
        : kind === "herb"
          ? copy.growthHerb
          : copy.growthLabels[kind] ?? kind,
    )
    .join(", ");
  const useLabel = usage
    .map((kind) =>
      kind === "food"
        ? copy.useFood
        : kind === "juice"
          ? copy.useJuice
          : kind === "cook"
            ? copy.useCook
            : copy.useTeaOther,
    )
    .join(", ");
  return (
    <div className={styles.traitCluster} aria-label={`${growthLabel} · ${usdaHint(zones, copy.usdaUnknown)} · ${useLabel}`}>
      <div className={styles.traitRow}>
        {growth.map((kind) => (
          <span
            key={kind}
            className={`${styles.traitIcon} ${
              kind === "fruit" ? styles.traitAmber : styles.traitGreen
            }`}
            title={
              kind === "fruit"
                ? copy.growthFruit
                : kind === "herb"
                  ? copy.growthHerb
                  : copy.growthLabels[kind] ?? kind
            }
          >
            <GrowthGlyph kind={kind} />
          </span>
        ))}
      </div>
      <p className={styles.usdaChip}>{usdaHint(zones, copy.usdaUnknown)}</p>
      <div className={styles.traitRow}>
        {usage.map((kind) => (
          <span
            key={kind}
            className={`${styles.traitIcon} ${
              kind === "food"
                ? styles.traitGreen
                : kind === "juice"
                  ? styles.traitRed
                  : kind === "cook"
                    ? styles.traitAmber
                    : styles.traitBlue
            }`}
            title={
              kind === "food"
                ? copy.useFood
                : kind === "juice"
                  ? copy.useJuice
                  : kind === "cook"
                    ? copy.useCook
                    : copy.useTeaOther
            }
          >
            <UseGlyph kind={kind} />
          </span>
        ))}
      </div>
    </div>
  );
}

function SymbolLegend({ copy }: { copy: ReturnType<typeof bookCopy> }) {
  return (
    <aside className={styles.legend} aria-label={copy.legendTitle}>
      <p className={styles.legendTitle}>{copy.legendTitle}</p>
      <div className={styles.legendGrid}>
        <p className={styles.legendItem}>
          <span className={`${styles.traitIcon} ${styles.traitGreen}`}>
            <GrowthGlyph kind="tree" />
          </span>
          <span className={`${styles.traitIcon} ${styles.traitGreen}`}>
            <GrowthGlyph kind="shrub" />
          </span>
          <span className={`${styles.traitIcon} ${styles.traitGreen}`}>
            <GrowthGlyph kind="climber" />
          </span>
          <span className={`${styles.traitIcon} ${styles.traitGreen}`}>
            <GrowthGlyph kind="herb" />
          </span>
          <span className={`${styles.traitIcon} ${styles.traitAmber}`}>
            <GrowthGlyph kind="fruit" />
          </span>
          <span>{copy.legendGrowth}</span>
        </p>
        <p className={styles.legendItem}>
          <span className={styles.usdaChip}>USDA 9–11</span>
          <span>{copy.legendUsda}</span>
        </p>
        <p className={styles.legendItem}>
          <span className={`${styles.traitIcon} ${styles.traitGreen}`}>
            <UseGlyph kind="food" />
          </span>
          <span className={`${styles.traitIcon} ${styles.traitRed}`}>
            <UseGlyph kind="juice" />
          </span>
          <span className={`${styles.traitIcon} ${styles.traitAmber}`}>
            <UseGlyph kind="cook" />
          </span>
          <span className={`${styles.traitIcon} ${styles.traitBlue}`}>
            <UseGlyph kind="tea" />
          </span>
          <span>{copy.legendUse}</span>
        </p>
        <p className={styles.legendItem}>
          <span className={`${styles.ampelBadge} ${styles.ampelGreen}`}>{copy.ampelEdible}</span>
          <span className={`${styles.ampelBadge} ${styles.ampelAmber}`}>{copy.ampelCheck}</span>
          <span className={`${styles.ampelBadge} ${styles.ampelRed}`}>{copy.ampelWarn}</span>
          <span>{copy.legendAmpel}</span>
        </p>
      </div>
    </aside>
  );
}

function StatusAmpel({
  items,
}: {
  items: { tone: "red" | "amber" | "green"; label: string }[];
}) {
  return (
    <div className={styles.ampel} role="status">
      {items.map((item) => (
        <span
          key={item.label}
          className={`${styles.ampelBadge} ${
            item.tone === "red"
              ? styles.ampelRed
              : item.tone === "amber"
                ? styles.ampelAmber
                : styles.ampelGreen
          }`}
        >
          {item.label}
        </span>
      ))}
    </div>
  );
}

function LeafSection({
  title,
  accent = "green",
  signet,
  children,
}: {
  title: string;
  accent?: "red" | "green" | "amber" | "blue";
  signet: SectionSignetName;
  children: ReactNode;
}) {
  return (
    <section
      className={`${styles.leafSection} ${
        accent === "red"
          ? styles.accentRed
          : accent === "amber"
            ? styles.accentAmber
            : accent === "blue"
              ? styles.accentBlue
              : styles.accentGreen
      }`}
    >
      <div className={styles.sectionHead}>
        <SectionSignet name={signet} />
        <h2 className={styles.proseTitle}>{title}</h2>
      </div>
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
  language = "de",
}: ArtSteckbriefProps) {
  const readerNav = useBookReaderNav();
  const copy = bookCopy(language);
  const { species, family, genus, profile, vernacular_names, regions, related, media } =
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

  const usda = new Set(profile.usda_hardiness_zones);
  const reviewStatus = resolveReviewStatus(profile, profile.review_status);
  const countries = regions
    .filter(
      (r) =>
        r.region?.region_type === "country" || r.region?.region_type === "area",
    )
    .map((r) => regionLabel(r.region, language))
    .filter(Boolean);

  const tasteLabels = profile.tastes.map((taste) => copy.tasteLabels[taste] ?? taste);
  const tastingNote = filledText(sample?.tastingNote);
  const uniqueFeature = filledText(profile.unique_feature);
  const storageNotes = filledText(profile.storage_notes);
  const bestUse = filledText(profile.best_use);
  const prepTip = filledText(profile.prep_tip);
  const flavorNotes = filledText(profile.flavor_notes);
  const pairingsNotes = filledText(profile.pairings_notes);
  const pollinationNotes = filledText(profile.pollination_notes);
  const careNotes = filledText(profile.care_notes);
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

  const showFruit = Boolean(
    profile.colors.length || fruitSizeDetail || seedInfo || shelfLife,
  );
  const showTaste = Boolean(
    tasteLabels.length ||
      tastingNote ||
      uniqueFeature ||
      flavorNotes ||
      bestUse ||
      prepTip ||
      showFruit,
  );
  const showUse = Boolean(usesLabel || usedParts || shelfLife || storageNotes || warnings.length);
  const showKitchen = Boolean(pairingsNotes || related.length || recipes.length);
  const showUseKitchen = Boolean(showUse || showKitchen || warnings.length);
  const showHarvest = Boolean(
    profile.years_to_fruit != null ||
      profile.self_fertile != null ||
      pollinationNotes ||
      filledText(profile.fruiting_season) ||
      profile.seed_type ||
      germination,
  );
  const showCare = Boolean(
    careNotes || growthLabel || plantHeight || profile.usda_hardiness_zones.length,
  );
  const showHolding = Boolean(showHarvest || showCare);
  const showDistribution = Boolean(
    regions.length || distribution || whereToFind || countries.length,
  );
  const hookLine =
    flavorNotes ||
    uniqueFeature ||
    bestUse ||
    tastingNote ||
    (tasteLabels.length ? tasteLabels.join(", ") : null);
  return (
    <article key={species.id} className={styles.leaf}>
      <div className={styles.heroRow}>
        <div className={styles.heroPhoto}>
          <FruitPlate
            media={media}
            scientificName={species.scientific_name}
            family={family.scientific_name}
            genus={genus.scientific_name}
            priority={interactive}
            fruitLikelyLabel={copy.fruitLikely}
            fruitWeakLabel={copy.fruitPhotoWeak}
          />
        </div>
        <TraitCluster
          forms={profile.growth_forms}
          zones={profile.usda_hardiness_zones}
          uses={profile.uses}
          copy={copy}
        />
      </div>

      <header className={styles.leafHead}>
        <div className={styles.headMain}>
          <div className={styles.headTop}>
            <BookPageKicker meta={meta} language={language} />
          </div>
          <p className={styles.kicker}>
            {family.scientific_name}
            {language === "de" && family.name_de ? ` · ${family.name_de}` : ""}
            {" · "}
            {genus.scientific_name}
          </p>
          {preferredName ? (
            <p className={styles.dimensionBadge}>{preferredName}</p>
          ) : null}
          <h1 className={styles.title}>{species.scientific_name}</h1>
          {species.authorship && <p className={styles.author}>{species.authorship}</p>}
          <StatusAmpel
            items={[
              warnings.length
                ? { tone: "red", label: copy.ampelWarn }
                : reviewStatus === "needs_review"
                  ? { tone: "amber", label: copy.ampelCheck }
                  : { tone: "green", label: copy.ampelEdible },
              reviewStatus === "needs_review"
                ? { tone: "amber", label: copy.reviewNeeded }
                : { tone: "green", label: copy.traitsChecked },
              ...(profile.needs_media_refresh
                ? [{ tone: "amber" as const, label: copy.mediaRefreshSpecies }]
                : []),
            ]}
          />
          {hookLine ? <p className={styles.hookLine}>{hookLine}</p> : null}
        </div>
      </header>

      {showTaste && (
        <LeafSection title={copy.tasteAroma} accent="amber" signet="taste">
          {tasteLabels.length > 0 && (
            <Fact label={copy.sweetnessAcidAroma} value={tasteLabels.join(", ")} />
          )}
          <Fact label={copy.tastingTexture} value={tastingNote} />
          <Fact label={copy.flavorNote} value={flavorNotes} />
          <Fact label={copy.bestUse} value={bestUse} />
          <Fact label={copy.preparation} value={prepTip} />
          <Fact label={copy.uniqueFeature} value={uniqueFeature} />
          {profile.colors.length > 0 && (
            <Fact label={copy.peelColor} value={profile.colors.join(", ")} />
          )}
          <Fact label={copy.kernelsSeeds} value={seedInfo} />
          <Fact label={copy.sizeScale} value={fruitSizeDetail} />
        </LeafSection>
      )}

      {showUseKitchen && (
        <LeafSection title={copy.useKitchen} accent="red" signet="use">
          <Fact label={copy.kitchen} value={usesLabel} />
          <Fact label={copy.usedParts} value={usedParts} />
          <Fact label={copy.shelfLife} value={shelfLife} />
          <Fact label={copy.storage} value={storageNotes} />
          {warnings.map((warning) => (
            <p key={warning} className={styles.warningNote}>
              <span className={`${styles.ampelBadge} ${styles.ampelRed}`}>{copy.ampelWarn}</span>
              <strong>{copy.hint}. </strong>
              {warning}
            </p>
          ))}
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
          {showKitchen ? (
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
          ) : null}
        </LeafSection>
      )}

      {showHolding && (
        <LeafSection title={copy.holdingGarden} accent="green" signet="care">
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

      {showDistribution && (
        <LeafSection title={copy.distribution} accent="blue" signet="map">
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
        </LeafSection>
      )}

      {interactive && (
        <LeafSection title={copy.notesActions} accent="amber" signet="notes">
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
        </LeafSection>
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
          <button type="button" className={styles.pageBtn} onClick={onPrev} aria-label={copy.toCover}>
            <span className={styles.footFull}>{copy.toCover}</span>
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
      <div className={styles.endBar} aria-hidden>
        <span />
        <span />
        <span />
        <span />
      </div>
      <SymbolLegend copy={copy} />
    </article>
  );
}
