import Link from "next/link";
import {
  GROWTH_FORM_LABELS,
  RARITY_LABELS,
  TASTE_LABELS,
  type SpeciesSteckbrief,
} from "@/lib/species";
import { ProHint } from "@/components/ProHint";
import styles from "./ArtSteckbrief.module.css";

type ArtSteckbriefProps = {
  data: SpeciesSteckbrief;
};

export function ArtSteckbrief({ data }: ArtSteckbriefProps) {
  const { species, family, genus, profile, vernacular_names, synonyms, regions, related } =
    data;

  const preferredName =
    vernacular_names.find((n) => n.is_preferred && n.language_code === "de")?.name ??
    vernacular_names[0]?.name;

  const continents = regions
    .filter((r) => r.region?.region_type === "continent")
    .map((r) => r.region?.name_de ?? r.region?.name)
    .filter(Boolean);
  const countries = regions
    .filter((r) => r.region?.region_type === "country")
    .map((r) => r.region?.name_de ?? r.region?.name)
    .filter(Boolean);

  return (
    <article className={styles.sheet}>
      <nav className={styles.crumb} aria-label="Brotkrumen">
        <Link href="/frucht-buch">Frucht-Buch</Link>
        <span aria-hidden="true">/</span>
        <span>{species.scientific_name}</span>
      </nav>

      <header className={styles.hero}>
        <p className={styles.kicker}>
          {family.scientific_name}
          {family.name_de ? ` · ${family.name_de}` : ""} · {genus.scientific_name}
        </p>
        <h1 className={styles.title}>{species.scientific_name}</h1>
        {preferredName && <p className={styles.vernacular}>{preferredName}</p>}
        {species.authorship && (
          <p className={styles.author}>{species.authorship}</p>
        )}
        {species.description && (
          <p className={styles.lead}>{species.description}</p>
        )}
      </header>

      <div className={styles.actions} aria-label="Aktionen">
        <ActionLink href="/frucht-buch/notizblock" label="Notizblock" />
        <ActionLink href="/frucht-buch/wunschliste" label="Wunschliste" />
        <ActionLink
          href={`/kladogramm?genus=${encodeURIComponent(genus.scientific_name)}`}
          label="Kladogramm"
        />
        <ActionLink
          href={`/rezepte?species=${encodeURIComponent(species.id)}`}
          label="Rezepte"
        />
        <ActionLink
          href={`/frucht-pairing?species=${encodeURIComponent(species.id)}`}
          label="Pairing"
        />
        <ActionLink
          href={`/karte?species=${encodeURIComponent(species.id)}`}
          label="Auf Karte"
        />
      </div>

      <div className={styles.grid}>
        <Fact
          label="Familie"
          value={family.scientific_name}
          hint="families"
        />
        <Fact label="Gattung" value={genus.scientific_name} hint="genera" />
        <Fact
          label="Wuchsform"
          value={profile.growth_forms.map((g) => GROWTH_FORM_LABELS[g]).join(", ")}
          hint="species_profiles.growth_forms"
        />
        <Fact
          label="USDA-Zonen"
          value={
            profile.usda_hardiness_zones.length
              ? profile.usda_hardiness_zones.join(", ")
              : "—"
          }
          hint="species_profiles.usda_hardiness_zones"
        />
        <Fact
          label="Farbe"
          value={profile.colors.join(", ") || "—"}
          hint="species_profiles.colors"
        />
        <Fact
          label="Größe"
          value={formatSize(profile)}
          hint="species_profiles.fruit_size_cm_*"
        />
        <Fact
          label="Geschmack"
          value={
            profile.tastes.map((t) => TASTE_LABELS[t] ?? t).join(", ") || "—"
          }
          hint="species_profiles.tastes"
        />
        <Fact
          label="Verwendung"
          value={profile.uses.join(", ") || "—"}
          hint="species_profiles.uses"
        />
        <Fact
          label="Was wird verwendet"
          value={profile.used_parts.join(", ") || "—"}
          hint="species_profiles.used_parts"
        />
        <Fact
          label="Häufigkeit"
          value={profile.rarity ? RARITY_LABELS[profile.rarity] : "—"}
          hint="species_profiles.rarity"
        />
        <Fact
          label="Kontinent"
          value={continents.join(", ") || "—"}
          hint="regions + species_regions"
        />
        <Fact
          label="Länder"
          value={countries.join(", ") || "—"}
          hint="regions + species_regions"
        />
      </div>

      <section className={styles.block}>
        <h2 className={styles.blockTitle}>Wo zu finden</h2>
        <p className={styles.blockText}>{profile.where_to_find ?? "—"}</p>
      </section>

      <section className={styles.block}>
        <h2 className={styles.blockTitle}>Verbreitung</h2>
        <p className={styles.blockText}>{profile.distribution ?? "—"}</p>
      </section>

      <section className={styles.proSection}>
        <div className={styles.proHead}>
          <h2 className={styles.blockTitle}>Erweiterte Merkmale</h2>
          <ProHint compact feature="Haltbarkeit, Samenanzahl, Verwandte und Alleinstellungsmerkmal" />
        </div>
        <div className={styles.grid}>
          <Fact
            label="Haltbarkeit"
            value={formatShelfLife(profile)}
            hint="species_profiles.shelf_life_days_*"
            pro
          />
          <Fact
            label="Samenanzahl"
            value={formatSeeds(profile)}
            hint="species_profiles.seed_count_*"
            pro
          />
          <Fact
            label="Alleinstellungsmerkmal"
            value={profile.unique_feature ?? "—"}
            hint="species_profiles.unique_feature"
            pro
          />
        </div>
        <div className={styles.related}>
          <h3 className={styles.relatedTitle}>
            Verwandte <span className={styles.proInline}>Pro</span>
          </h3>
          {related.length === 0 ? (
            <p className={styles.blockText}>Keine Verwandten verknüpft.</p>
          ) : (
            <ul className={styles.relatedList}>
              {related.map((item) => (
                <li key={item.id}>
                  <Link href={`/frucht-buch/${item.id}`}>{item.scientific_name}</Link>
                </li>
              ))}
            </ul>
          )}
        </div>
        {profile.storage_notes && (
          <p className={styles.notes}>{profile.storage_notes}</p>
        )}
      </section>

      {(vernacular_names.length > 0 || synonyms.length > 0) && (
        <section className={styles.block}>
          <h2 className={styles.blockTitle}>Namen</h2>
          {vernacular_names.length > 0 && (
            <p className={styles.blockText}>
              <strong>Trivialnamen:</strong>{" "}
              {vernacular_names.map((n) => `${n.name} (${n.language_code})`).join(" · ")}
            </p>
          )}
          {synonyms.length > 0 && (
            <p className={styles.blockText}>
              <strong>Synonyme:</strong>{" "}
              {synonyms.map((s) => s.synonym_name).join(" · ")}
            </p>
          )}
        </section>
      )}
    </article>
  );
}

function ActionLink({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} className={styles.action}>
      {label}
    </Link>
  );
}

function Fact({
  label,
  value,
  hint,
  pro = false,
}: {
  label: string;
  value: string;
  hint?: string;
  pro?: boolean;
}) {
  return (
    <div className={styles.fact}>
      <p className={styles.factLabel}>
        {label}
        {pro && <span className={styles.proInline}>Pro</span>}
      </p>
      <p className={styles.factValue} title={hint}>
        {value || "—"}
      </p>
    </div>
  );
}

function formatSize(profile: SpeciesSteckbrief["profile"]): string {
  if (profile.size_label && profile.fruit_size_cm_min != null) {
    return `${profile.size_label} (${profile.fruit_size_cm_min}–${profile.fruit_size_cm_max ?? "?"} cm)`;
  }
  if (profile.fruit_size_cm_min != null) {
    return `${profile.fruit_size_cm_min}–${profile.fruit_size_cm_max ?? "?"} cm`;
  }
  return profile.size_label ?? "—";
}

function formatShelfLife(profile: SpeciesSteckbrief["profile"]): string {
  if (profile.shelf_life_days_min == null && profile.shelf_life_days_max == null) {
    return "—";
  }
  return `${profile.shelf_life_days_min ?? "?"}–${profile.shelf_life_days_max ?? "?"} Tage`;
}

function formatSeeds(profile: SpeciesSteckbrief["profile"]): string {
  if (profile.seed_count_notes) return profile.seed_count_notes;
  if (profile.seed_count_min == null && profile.seed_count_max == null) return "—";
  return `${profile.seed_count_min ?? "?"}–${profile.seed_count_max ?? "?"}`;
}
