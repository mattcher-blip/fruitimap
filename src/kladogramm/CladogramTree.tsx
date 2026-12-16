"use client";

import Link from "next/link";
import type { CladogramTree as TreeData } from "@/lib/cladogram";
import styles from "./kladogramm.module.css";

type CladogramTreeProps = {
  tree: TreeData;
  focusGenus?: string | null;
  selectedSpeciesId?: string | null;
  onSelectSpecies?: (id: string) => void;
};

export function CladogramTree({
  tree,
  focusGenus,
  selectedSpeciesId,
  onSelectSpecies,
}: CladogramTreeProps) {
  if (tree.families.length === 0) {
    return <p className={styles.empty}>Keine Taxa für die aktuellen Filter.</p>;
  }

  const relatedMap = new Map<string, string[]>();
  for (const edge of tree.relatedEdges) {
    const a = relatedMap.get(edge.from) ?? [];
    a.push(edge.to);
    relatedMap.set(edge.from, a);
    const b = relatedMap.get(edge.to) ?? [];
    b.push(edge.from);
    relatedMap.set(edge.to, b);
  }

  return (
    <div className={styles.tree} aria-label="Kladogramm Familie → Gattung → Art">
      <div className={styles.root}>Früchte / Angiospermae</div>
      {tree.families.map((family) => (
        <div key={family.id} className={styles.familyBranch}>
          <div className={styles.familyNode}>
            <span className={styles.rank}>Familie</span>
            <strong>{family.scientific_name}</strong>
            {family.name_de && <span className={styles.muted}> · {family.name_de}</span>}
          </div>
          {family.genera.map((genus) => {
            const focused =
              focusGenus &&
              genus.scientific_name.toLowerCase().includes(focusGenus.toLowerCase());
            return (
              <div
                key={genus.id}
                className={focused ? `${styles.genusBranch} ${styles.genusFocus}` : styles.genusBranch}
              >
                <div className={styles.genusNode}>
                  <span className={styles.rank}>Gattung</span>
                  <strong>{genus.scientific_name}</strong>
                  {genus.name_de && <span className={styles.muted}> · {genus.name_de}</span>}
                </div>
                <ul className={styles.speciesList}>
                  {genus.species.map((sp) => {
                    const selected = selectedSpeciesId === sp.id;
                    const related = relatedMap.get(sp.id) ?? [];
                    return (
                      <li key={sp.id}>
                        <button
                          type="button"
                          className={
                            selected
                              ? `${styles.speciesLeaf} ${styles.speciesSelected}`
                              : styles.speciesLeaf
                          }
                          onClick={() => onSelectSpecies?.(sp.id)}
                        >
                          <span className={styles.speciesName}>{sp.scientific_name}</span>
                          {sp.vernacular && (
                            <span className={styles.vernacular}>{sp.vernacular}</span>
                          )}
                        </button>
                        <div className={styles.speciesLinks}>
                          <Link href={`/frucht-buch/${sp.id}`}>Steckbrief</Link>
                          {related.length > 0 && (
                            <span className={styles.relatedHint}>
                              Verwandte:{" "}
                              {related.map((id, idx) => (
                                <span key={id}>
                                  {idx > 0 && ", "}
                                  <Link href={`/frucht-buch/${id}`}>{shortName(id, tree)}</Link>
                                </span>
                              ))}
                            </span>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

function shortName(id: string, tree: TreeData): string {
  for (const fam of tree.families) {
    for (const gen of fam.genera) {
      const hit = gen.species.find((s) => s.id === id);
      if (hit) return hit.scientific_name;
    }
  }
  return id;
}
