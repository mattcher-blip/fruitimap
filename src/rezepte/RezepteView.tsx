"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { SearchFilters } from "@/components/search-filters";
import { ProHint } from "@/components/ProHint";
import { BookTransitLinks } from "@/components/BookTransitLinks";
import moduleStyles from "@/components/ModulePage.module.css";
import { emptySearchState, type SearchState } from "@/lib/filters";
import {
  DEMO_RECIPES,
  filterRecipes,
  type RecipeSuggestion,
} from "@/lib/recipes";
import { getSteckbriefById } from "@/lib/species";
import styles from "./rezepte.module.css";

export function RezepteView() {
  const params = useSearchParams();
  const focusSpecies = params.get("species");
  const [search, setSearch] = useState<SearchState>(emptySearchState);

  const recipes = useMemo(
    () => filterRecipes(DEMO_RECIPES, search, focusSpecies),
    [search, focusSpecies],
  );

  const freeRecipes = recipes.filter((r) => !r.pro);
  const proRecipes = recipes.filter((r) => r.pro);

  return (
    <>
      <div className={styles.toolbar}>
        <BookTransitLinks speciesId={focusSpecies} />
        {focusSpecies && (
          <p className={styles.focusNote}>
            Gefiltert auf Art {getSteckbriefById(focusSpecies)?.species.scientific_name ?? focusSpecies}
          </p>
        )}
      </div>

      <div className={styles.layout}>
        <section className={moduleStyles.section}>
          <SearchFilters title="Rezeptfilter" showProGates onChange={setSearch} />
        </section>

        <section className={styles.results}>
          <h2 className={moduleStyles.sectionTitle}>
            Vorschläge ({freeRecipes.length})
          </h2>
          {freeRecipes.length === 0 ? (
            <p className={styles.empty}>Keine Rezepte für diese Filter.</p>
          ) : (
            <ul className={styles.list}>
              {freeRecipes.map((recipe) => (
                <RecipeCard key={recipe.id} recipe={recipe} />
              ))}
            </ul>
          )}

          {proRecipes.length > 0 && (
            <div className={styles.proBlock}>
              <ProHint feature="Community-Rezepte, Merkliste und erweiterte Menüfolgen" />
              <ul className={styles.list}>
                {proRecipes.map((recipe) => (
                  <RecipeCard key={recipe.id} recipe={recipe} locked />
                ))}
              </ul>
            </div>
          )}
        </section>
      </div>
    </>
  );
}

function RecipeCard({
  recipe,
  locked = false,
}: {
  recipe: RecipeSuggestion;
  locked?: boolean;
}) {
  return (
    <li className={locked ? `${styles.card} ${styles.cardPro}` : styles.card}>
      <div className={styles.cardHead}>
        <h3 className={styles.cardTitle}>{recipe.title}</h3>
        {recipe.pro && <span className={styles.proBadge}>Pro</span>}
      </div>
      <p className={styles.summary}>{recipe.summary}</p>
      <p className={styles.meta}>
        Geschmack: {recipe.tastes.join(", ") || "—"} · Verwendung:{" "}
        {recipe.uses.join(", ") || "—"}
      </p>
      <div className={styles.speciesRow}>
        {recipe.species_ids.map((id) => {
          const s = getSteckbriefById(id);
          return (
            <Link key={id} href={`/frucht-buch/${id}`} className={styles.speciesChip}>
              {s?.species.scientific_name ?? id}
            </Link>
          );
        })}
      </div>
      {!locked && recipe.species_ids[0] && (
        <BookTransitLinks speciesId={recipe.species_ids[0]} />
      )}
    </li>
  );
}
