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
  buildPairings,
  getSpeciesOptions,
  pairingReasonLabel,
  resolvePair,
  type FruitPairing,
} from "@/lib/pairing";
import styles from "./frucht-pairing.module.css";

export function FruchtPairingView() {
  const params = useSearchParams();
  const focusSpecies = params.get("species");
  const options = useMemo(() => getSpeciesOptions(), []);

  const [fruitA, setFruitA] = useState(focusSpecies ?? options[0]?.id ?? "");
  const [fruitB, setFruitB] = useState(options[1]?.id ?? options[0]?.id ?? "");
  const [search, setSearch] = useState<SearchState>(emptySearchState);

  const activePair = useMemo(
    () => resolvePair(fruitA || null, fruitB || null),
    [fruitA, fruitB],
  );

  const suggestions = useMemo(() => {
    let pairs = buildPairings(focusSpecies);
    const q = search.query.trim().toLowerCase();
    const taste = search.filters.taste;
    if (q) {
      pairs = pairs.filter((p) => {
        const hay = `${p.a.species.scientific_name} ${p.b.species.scientific_name} ${p.blurb}`.toLowerCase();
        return hay.includes(q);
      });
    }
    if (Array.isArray(taste) && taste.length > 0) {
      pairs = pairs.filter((p) =>
        taste.some(
          (t) =>
            p.a.profile.tastes.includes(t) && p.b.profile.tastes.includes(t),
        ),
      );
    }
    return pairs;
  }, [focusSpecies, search]);

  return (
    <>
      <div className={styles.toolbar}>
        <BookTransitLinks speciesId={fruitA || focusSpecies} />
      </div>

      <div className={styles.layout}>
        <div className={styles.stack}>
          <section className={styles.pair} aria-label="Fruchtpaar wählen">
            <div className={styles.slot}>
              <span className={styles.slotLabel}>Frucht A</span>
              <select
                className={styles.select}
                value={fruitA}
                onChange={(e) => setFruitA(e.target.value)}
              >
                {options.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.scientific_name}
                  </option>
                ))}
              </select>
              {fruitA && <BookTransitLinks speciesId={fruitA} />}
            </div>
            <div className={styles.plus} aria-hidden="true">
              +
            </div>
            <div className={styles.slot}>
              <span className={styles.slotLabel}>Frucht B</span>
              <select
                className={styles.select}
                value={fruitB}
                onChange={(e) => setFruitB(e.target.value)}
              >
                {options.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.scientific_name}
                  </option>
                ))}
              </select>
              {fruitB && <BookTransitLinks speciesId={fruitB} />}
            </div>
          </section>

          <section className={styles.result}>
            <h2 className={styles.resultTitle}>Aktives Pairing</h2>
            {!activePair ? (
              <p className={styles.empty}>
                Keine klare Passung — Geschmack oder Verwendung überschneiden sich nicht.
              </p>
            ) : (
              <>
                <p className={styles.blurb}>
                  <Link href={`/frucht-buch/${activePair.a.species.id}`}>
                    {activePair.a.species.scientific_name}
                  </Link>
                  {" + "}
                  <Link href={`/frucht-buch/${activePair.b.species.id}`}>
                    {activePair.b.species.scientific_name}
                  </Link>
                  {" — "}
                  {activePair.blurb}
                </p>
                <div className={styles.reasons}>
                  {activePair.reasons.map((r) => (
                    <span key={r} className={styles.reason}>
                      {pairingReasonLabel(r)}
                    </span>
                  ))}
                  <span className={styles.reason}>Score {activePair.score}</span>
                </div>
              </>
            )}
          </section>

          <section>
            <h2 className={moduleStyles.sectionTitle}>
              Vorschläge ({suggestions.length})
            </h2>
            {suggestions.length === 0 ? (
              <p className={styles.empty}>Keine Pairings für diese Filter.</p>
            ) : (
              <ul className={styles.list}>
                {suggestions.map((pair) => (
                  <PairingCard
                    key={pair.id}
                    pair={pair}
                    onPick={() => {
                      setFruitA(pair.a.species.id);
                      setFruitB(pair.b.species.id);
                    }}
                  />
                ))}
              </ul>
            )}
          </section>

          <ProHint feature="KI-gestützte Pairings und gespeicherte Sets" />
        </div>

        <section className={moduleStyles.section}>
          <SearchFilters title="Pairing-Filter" showProGates onChange={setSearch} />
        </section>
      </div>
    </>
  );
}

function PairingCard({
  pair,
  onPick,
}: {
  pair: FruitPairing;
  onPick: () => void;
}) {
  return (
    <li className={pair.pro ? `${styles.card} ${styles.cardPro}` : styles.card}>
      <h3 className={styles.cardTitle}>
        {pair.a.species.scientific_name} + {pair.b.species.scientific_name}
        {pair.pro && <span className={styles.proBadge}>Pro</span>}
      </h3>
      <p className={styles.meta}>{pair.blurb}</p>
      <div className={styles.reasons}>
        {pair.reasons.map((r) => (
          <span key={r} className={styles.reason}>
            {pairingReasonLabel(r)}
          </span>
        ))}
      </div>
      <div className={styles.reasons}>
        <button type="button" className={styles.reason} onClick={onPick}>
          Übernehmen
        </button>
        <Link className={styles.reason} href={`/frucht-buch/${pair.a.species.id}`}>
          Steckbrief A
        </Link>
        <Link className={styles.reason} href={`/frucht-buch/${pair.b.species.id}`}>
          Steckbrief B
        </Link>
        <Link
          className={styles.reason}
          href={`/frucht-buch/notizblock`}
        >
          Notizblock
        </Link>
        <Link className={styles.reason} href="/frucht-buch/wunschliste">
          Wunschliste
        </Link>
      </div>
    </li>
  );
}
