"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { SearchFilters } from "@/components/search-filters";
import { ProHint } from "@/components/ProHint";
import moduleStyles from "@/components/ModulePage.module.css";
import type { SearchState } from "@/lib/filters";
import { emptySearchState } from "@/lib/filters";
import { listSteckbriefe } from "@/lib/species";
import { SpeciesCard } from "./SpeciesCard";
import styles from "./frucht-buch.module.css";

export function FruchtBuchPage() {
  const [search, setSearch] = useState<SearchState>(emptySearchState());
  const all = useMemo(() => listSteckbriefe(), []);

  const filtered = useMemo(() => {
    const q = search.query.trim().toLowerCase();
    const f = search.filters;

    return all.filter((item) => {
      if (q) {
        // Entspricht später species + vernacular_names + taxonomic_synonyms + search_document
        const hay = [
          item.species.scientific_name,
          item.family.scientific_name,
          item.genus.scientific_name,
          item.species.description,
          ...item.vernacular_names.map((n) => n.name),
          ...item.synonyms.map((s) => s.synonym_name),
          item.profile.unique_feature,
          item.profile.where_to_find,
          item.profile.distribution,
          ...item.profile.colors,
          ...item.profile.uses,
          ...item.profile.used_parts,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }

      if (typeof f.family === "string" && f.family) {
        if (!item.family.scientific_name.toLowerCase().includes(f.family.toLowerCase())) {
          return false;
        }
      }
      if (typeof f.genus === "string" && f.genus) {
        if (!item.genus.scientific_name.toLowerCase().includes(f.genus.toLowerCase())) {
          return false;
        }
      }
      if (Array.isArray(f.growth_form) && f.growth_form.length > 0) {
        if (!f.growth_form.some((g) => item.profile.growth_forms.includes(g as never))) {
          return false;
        }
      }
      if (Array.isArray(f.taste) && f.taste.length > 0) {
        if (!f.taste.some((t) => item.profile.tastes.includes(t))) return false;
      }
      if (Array.isArray(f.usda_zones) && f.usda_zones.length > 0) {
        const zones = f.usda_zones.map(Number);
        if (!zones.some((z) => item.profile.usda_hardiness_zones.includes(z))) {
          return false;
        }
      }
      if (typeof f.rarity === "string" && f.rarity) {
        if (item.profile.rarity !== f.rarity) return false;
      }
      if (typeof f.color === "string" && f.color) {
        const c = f.color.toLowerCase();
        if (!item.profile.colors.some((x) => x.toLowerCase().includes(c))) return false;
      }
      return true;
    });
  }, [all, search]);

  return (
    <main className={moduleStyles.page}>
      <header className={moduleStyles.intro}>
        <h1 className={moduleStyles.title}>Frucht-Buch</h1>
        <p className={moduleStyles.lead}>
          Artenprofile mit Suche und Filtern — angebunden an das Supabase-Schema.
        </p>
      </header>

      <nav className={moduleStyles.subnav} aria-label="Frucht-Buch Bereiche">
        <Link href="/frucht-buch" className={`${moduleStyles.sublink} ${moduleStyles.sublinkActive}`}>
          Arten
        </Link>
        <Link href="/frucht-buch/notizblock" className={moduleStyles.sublink}>
          Notizblock
        </Link>
        <Link href="/frucht-buch/wunschliste" className={moduleStyles.sublink}>
          Wunschliste
        </Link>
      </nav>

      <div className={moduleStyles.split}>
        <section className={moduleStyles.section}>
          <SearchFilters
            title="Suche & Filter"
            showSchemaHints
            onChange={setSearch}
          />
        </section>
        <section className={styles.results}>
          <div className={styles.resultsHead}>
            <h2 className={moduleStyles.sectionTitle}>
              Treffer ({filtered.length})
            </h2>
            <ProHint compact feature="Gespeicherte Filtersätze" />
          </div>
          <div className={styles.grid}>
            {filtered.map((item) => {
              const vernacular = item.vernacular_names.find((n) => n.is_preferred)?.name;
              return (
                <SpeciesCard
                  key={item.species.id}
                  id={item.species.id}
                  scientificName={item.species.scientific_name}
                  vernacularName={vernacular}
                  family={item.family.scientific_name}
                  genus={item.genus.scientific_name}
                  summary={item.species.description ?? undefined}
                />
              );
            })}
            {filtered.length === 0 && (
              <p className={moduleStyles.muted}>Keine Arten für diese Filter.</p>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
